import { mediaEnabled } from "../mediaConfig";
import {changedSelection,launchSelection,selectionFilter} from "./launchSelection";
/** Leader choices before launch: game, host mode, world, server, edition, name, visibility, ready. */
import { randomBytes } from "crypto";
import { Types } from "mongoose";
import { canUseSavedWorld, discardUnplayedPartyWorld, supportsSavedWorlds } from "@/lib/savedWorlds";
import dbConnect from "@/lib/db";
import Party from "@/lib/models/Party";
import { getGame } from "@/lib/catalog";
import { SITE_URL } from "@/lib/site";
import { couchJoinUrl } from "@/lib/couch/joinUrl";
import { listEditionsForGame } from "@/lib/editions";
import { type PartyVisibility, type PartyPayload, type OpenRaModSlug, normalizePartyName, OPENRA_MODS } from "@/lib/playTogether/types";
import { openRaEditionAllowsStockModPicker } from "@/lib/multiplayer/openRaMod";
import { armaCwrServerSelection } from "@/lib/multiplayer/armaCwrSelection";
import { trackPartyEvent } from "@/lib/playTogether/partyTelemetry";
import { setPresenceParty } from "@/lib/presence/server";
import { renamePartyDiscordVoice } from "@/lib/playTogether/discordPartyProvision";
import { releasePartyHost } from "@/lib/gameHost/provision";
import { releasePartyLan } from "@/lib/virtualLan/provision";
import { defaultHostMode, isValidHostMode, resolvedHostMode } from "@/lib/multiplayer/hostModes";
import { partyEditionOptions, preferredPartyEditionSlug, requiredPartyEditionSlug } from "@/lib/playTogether/partyEdition";
import { hasSteamPartyClients } from "@/lib/multiplayer/partyClients";
import { checkConfigSync } from "./configSync";
import { parsePublicServer, preloadPartyGame, provisionPartyConnectInBackground, resetPartyConnectState } from "./connect";
import { resolvePartyPeople } from "./people";
import { loadPartyAsLeader, partyReply, type PartyLoadedDoc } from "./guards";
import { attachConfigSync, hashPartyPassword, partyMemberIds, partyPayloadForDoc } from "./serialize";

// A player must reconfirm when the target changes, even if they readied
// while the host was choosing it. Keep chat, members and voice in the room.
async function changeTarget(doc:PartyLoadedDoc,patch:Record<string,unknown>,reset:boolean){
  const filter=selectionFilter(doc);
  const active=doc.status==="playing" || doc.status==="launching";
  if(reset) {
    resetPartyConnectState(doc);
    const empty=doc.toObject();
    Object.assign(patch,{hosted:empty.hosted,lan:empty.lan,couch:empty.couch,publicServer:empty.publicServer});
  }
  const old=await Party.findOneAndUpdate({
    ...filter,...(active ? {status:doc.status,launchAttempt:doc.launchAttempt??null} : {status:{$in:["ready","forming"]}})
  },{...(patch.gameSlug ? {$addToSet:{gamesPlayed:patch.gameSlug}} : {}),$set:{...patch,lastActivity:new Date(),status:"forming","members.$[].ready":false,
    selfHostReady:false,selfHostReadyAt:null,launchAttempt:null,launchUntil:null,launchTicket:null}},
    {returnDocument:"before"});
  if(!old)return null;
  if(reset) {
    const cleanup=await Promise.allSettled([
      old.hosted?.roomId ? releasePartyHost(old) : Promise.resolve(),
      old.lan?.groupId || old.lan?.setupKeyId ? releasePartyLan(old) : Promise.resolve()
    ]);
    if(cleanup.some(r=>r.status==="rejected") || old.hosted?.status==="release-pending")
      console.warn("[party] Previous target needs cleanup",String(doc._id));
  }
  return Party.findById(doc._id);
}

const retrySelection={error:"The party changed. Review the settings and try again.",status:400 as const};

/* ─── game (picked after create) ─────────────────────────────────────────── */

export async function setPartyGame(
  partyId: string,
  leaderId: string,
  gameSlug: string
): Promise<{ party: PartyPayload; status: 200 } | { error: string; status: 400 | 403 | 404 }> {
  const slug = gameSlug.trim();
  const game = slug ? await getGame(slug, { includeTesting: true }) : null;
  if (!game) return { error: "Game not found", status: 404 };

  const loaded = await loadPartyAsLeader(partyId, leaderId, "Only the leader can change the game");
  if ("error" in loaded) return loaded;
  let doc = loaded.doc;
  if (doc.tournamentMatchId) return {error:"The tournament sets the game for this match.",status:400};
  if (slug === "stalker-anomaly" && doc.members.length > 5)
    return { error: "xrRazom supports five players including the host.", status: 400 };

  /*
   * Switching games mid-session is the normal way a party moves on: play one
   * game, finish, pick another. That means winding the party back to forming —
   * the old dedicated server is released so it is not left running for a game
   * nobody is in, and everyone re-readies for the new pick rather than being
   * carried into it by a stale ready flag.
   */
  const previousSlug = String(doc.gameSlug || "");
  const switchingGame = previousSlug !== slug;
  const editions=await listEditionsForGame(game);
  // A per-game edition slug (especially "official") is not transferable.
  // Preserve an existing valid choice only when repairing the same game.
  const editionSlug=preferredPartyEditionSlug(editions,switchingGame?null:doc.editionSlug,slug);
  if (!editionSlug && hasSteamPartyClients(slug)) return {error:"No multiplayer edition is available.",status:400};
  if(switchingGame || (editionSlug??null)!==(doc.editionSlug??null)){
    doc=await changeTarget(doc,{
      gameSlug:slug,importedSlug:null,editionSlug,modSlugs:[],versionSelectedByHost:false,
      hostMode:defaultHostMode(slug,editionSlug),openRaMod:null,savedWorldId:null,keepWorld:false,
      ...(slug==="stalker-anomaly"?{maxSize:Math.min(doc.maxSize||5,5)}:{})
    },true);
    if(!doc)return retrySelection;
  }
  preloadPartyGame(doc);
  const memberIds: string[] = doc.members.map((m: { userId: unknown }) => String(m.userId));
  const plain = doc.toObject() as Record<string, unknown>;
  const [, people] = await Promise.all([
    Promise.all(
      memberIds.map((userId) =>
        setPresenceParty(userId, { partyId: String(doc._id), gameSlug: slug })
      )
    ),
    resolvePartyPeople(partyMemberIds(plain)),
  ]);

  let updated = await partyPayloadForDoc(plain, { people, gameTitle: game.title });
  trackPartyEvent("party_game_set", {
    partyId: updated.id,
    gameSlug: slug,
    userId: leaderId,
  });
  if (updated.gameSlug) {
    // The game just changed, so anything cached describes the previous one.
    const sync = await checkConfigSync(updated.id, { doc: plain, fresh: true });
    if (!("error" in sync)) {
      updated = { ...updated, configSync: sync.sync };
      if (!sync.sync.allReady) {
        trackPartyEvent("party_config_sync", {
          partyId: updated.id,
          gameSlug: slug,
          userId: leaderId,
          allReady: false,
          missing: sync.sync.members.filter((m) => !m.hasGame).map((m) => m.userId),
        });
      }
    }
  }
  return {
    party: updated,
    status: 200,
  };
}

/**
 * Change where the party's room runs.
 *
 * Leader-only. A mode switch ends the current party session and releases its
 * old connection before the new mode is offered to members.
 */
export async function setPartyHostMode(
  partyId: string,
  leaderId: string,
  requestedMode: string
): Promise<{ party: PartyPayload; status: 200 } | { error: string; status: 400 | 403 | 404 }> {
  const loaded = await loadPartyAsLeader(partyId, leaderId, "Only the leader can change where the game is hosted");
  if ("error" in loaded) return loaded;
  let doc = loaded.doc;

  const slug = String(doc.gameSlug || "");
  if (!slug) return { error: "Pick a game first", status: 400 };
  // Native lobbies use the existing null default. Never persist a UI sentinel.
  const hostMode = requestedMode === "native" && defaultHostMode(slug, doc.editionSlug) === null &&
    (isValidHostMode(slug, "couch", doc.editionSlug) || isValidHostMode(slug, "self", doc.editionSlug)) ? null : requestedMode;
  if (hostMode !== null && !isValidHostMode(slug, hostMode, doc.editionSlug)) {
    return { error: "That hosting option is not available for this game", status: 400 };
  }
  if (doc.hostMode !== hostMode) {
    doc=await changeTarget(doc,{hostMode},true);
    if(!doc)return retrySelection;
    trackPartyEvent("party_host_mode_set", { partyId: String(doc._id), gameSlug: slug, userId: leaderId, hostMode });
  }

  const current = doc;
  if (!current) return { error: "Party not found", status: 404 };
  return { party: await partyPayloadForDoc(provisionPartyConnectInBackground(current, current.toObject())), status: 200 };
}

/**
 * Choose which saved world the party's PlayBound server runs.
 *
 * Picking "PlayBound server" provisions straight away, and that first start
 * creates a new world. So switching here restarts the room on the chosen
 * world, and drops the world the party created moments ago if nobody has
 * played on it outside this party. `worldId` null means "New world".
 */
export async function setPartySavedWorld(
  partyId: string,
  leaderId: string,
  worldId: string | null
): Promise<{ party: PartyPayload; status: 200 } | { error: string; status: 400 | 403 | 404 }> {
  const loaded = await loadPartyAsLeader(partyId, leaderId, "Only the leader can choose the world");
  if ("error" in loaded) return loaded;
  let doc = loaded.doc;
  const slug = String(doc.gameSlug || "");
  if (!supportsSavedWorlds(slug) || resolvedHostMode(slug, doc.hostMode, doc.hosted, doc.editionSlug) !== "dedicated") {
    return { error: "Saved worlds are only for PlayBound servers of this game", status: 400 };
  }
  if (doc.status === "playing" || doc.status === "launching") {
    return { error: "Can't change the world while the game is running", status: 400 };
  }
  if (worldId && !(await canUseSavedWorld(leaderId, worldId, slug))) {
    return { error: "That saved world is not available", status: 400 };
  }

  const previous = doc.savedWorldId ? String(doc.savedWorldId) : null;
  if (previous !== worldId) {
    const old=doc;
    doc=await changeTarget(doc,{savedWorldId:worldId ? new Types.ObjectId(worldId) : null},true);
    if(!doc)return retrySelection;
    if (previous) await discardUnplayedPartyWorld(previous, old);
  }
  return { party: await partyPayloadForDoc(provisionPartyConnectInBackground(doc, doc.toObject())), status: 200 };
}

/**
 * Opt a party on a hosting plan into keeping its world.
 *
 * Leader-only, before launch: the room is started on the saved world or not
 * at all, so changing it mid-game would split the save. Worlds nobody plays
 * for the retention window are deleted; the screen says so when this is on.
 */
export async function setPartyKeepWorld(
  partyId: string,
  leaderId: string,
  keep: boolean
): Promise<{ party: PartyPayload; status: 200 } | { error: string; status: 400 | 403 | 404 }> {
  const loaded = await loadPartyAsLeader(partyId, leaderId, "Only the leader can choose whether to save the world");
  if ("error" in loaded) return loaded;
  let doc = loaded.doc;
  if (!supportsSavedWorlds(String(doc.gameSlug || ""))) {
    return { error: "This game does not keep saved worlds", status: 400 };
  }
  if (doc.status === "playing" || doc.status === "launching") {
    return { error: "Choose whether to save the world before you start the game", status: 400 };
  }
  if (Boolean(doc.keepWorld) !== keep) {
    doc=await changeTarget(doc,{keepWorld:keep},false);
    if(!doc)return retrySelection;
  }
  return { party: await partyPayloadForDoc(doc.toObject()), status: 200 };
}

/**
 * Pick a community dedicated server for a party on public host mode.
 *
 * Leader-only. Refused while playing so members are not sent to a different
 * address mid-session. Switching games or host modes already clears the pick.
 */
/**
 * Publish the leader's couch session to the party, so members get the
 * controller link without the leader reading a code out loud.
 *
 * Called by the leader's launcher right after it starts a couch session, and
 * again with null when the session ends. The join code is not a credential —
 * it is what a phone types to join, and the party is already the set of people
 * meant to have it — so this stores it verbatim rather than handing it out
 * through a per-member call the way the LAN setup key is.
 */
export async function setPartyCouchSession(
  partyId: string,
  leaderId: string,
  raw: unknown
): Promise<{ party: PartyPayload; status: 200 } | { error: string; status: 400 | 403 | 404 }> {
  const loaded = await loadPartyAsLeader(partyId, leaderId, "Only the leader runs the game in couch mode");
  if ("error" in loaded) return loaded;
  const doc = loaded.doc;

  const slug = String(doc.gameSlug || "");
  if (!slug) return { error: "Pick a game first", status: 400 };
  if (resolvedHostMode(slug, doc.hostMode, doc.hosted, doc.editionSlug) !== "couch") {
    return { error: "This party is not playing couch co-op", status: 400 };
  }

  if (!doc.couch) doc.couch = {};

  if (raw === null) {
    doc.couch.status = "none";
    doc.couch.joinCode = null;
    doc.couch.joinUrl = null;
    doc.couch.error = null;
    doc.couch.startedAt = null;
  } else {
    const o = (raw || {}) as Record<string, unknown>;
    const error = typeof o.error === "string" ? o.error.trim().slice(0, 300) : "";
    if (error) {
      doc.couch.status = "failed";
      doc.couch.error = error;
      doc.couch.joinCode = null;
      doc.couch.joinUrl = null;
    } else {
      const joinCode = typeof o.joinCode === "string" ? o.joinCode.trim() : "";
      // Codes come from createCouchSession; anything else is a client bug or a
      // forged call, and a bad code would send the whole party to a dead page.
      if (!/^[A-Za-z0-9-]{4,16}$/.test(joinCode)) {
        return { error: "That couch code is not valid.", status: 400 };
      }
      doc.couch.status = "ready";
      doc.couch.error = null;
      doc.couch.joinCode = joinCode;
      // Never persist a launcher-supplied URL. Even the leader is not allowed
      // to turn a party response into an arbitrary phishing link.
      doc.couch.joinUrl = couchJoinUrl(joinCode, SITE_URL);
      doc.couch.startedAt = new Date();
    }
  }

  doc.lastActivity = new Date();
  await doc.save();
  return partyReply(doc);
}

export async function setPartyPublicServer(
  partyId: string,
  leaderId: string,
  raw: unknown
): Promise<{ party: PartyPayload; status: 200 } | { error: string; status: 400 | 403 | 404 }> {
  const loaded = await loadPartyAsLeader(partyId, leaderId, "Only the leader can pick the public server");
  if ("error" in loaded) return loaded;
  let doc = loaded.doc;
  if (doc.status === "playing" || doc.status === "launching") {
    return { error: "Can't change servers while the party is in a game", status: 400 };
  }

  const slug = String(doc.gameSlug || "");
  if (!slug) return { error: "Pick a game first", status: 400 };

  const hostMode = resolvedHostMode(slug, doc.hostMode, doc.hosted, doc.editionSlug);
  if (hostMode !== "public") {
    return { error: "This party is not set to a public server", status: 400 };
  }
  if (!isValidHostMode(slug, "public", doc.editionSlug)) {
    return { error: "This game has no public server list", status: 400 };
  }

  const parsed = parsePublicServer(raw);
  if ("error" in parsed) {
    return { error: parsed.error, status: 400 };
  }

  const server = parsed;
  const patch: Record<string,unknown>={hostMode:"public"};
  if (slug === "arma-cold-war-assault-remastered") {
    let selection;
    try { selection = armaCwrServerSelection(server.mod); }
    catch (error) { return { error: error instanceof Error ? error.message : "Unsupported ARMA server content", status: 400 }; }
    patch.editionSlug = selection.editionSlug;
    patch.modSlugs = selection.modSlugs;
    patch.versionSelectedByHost = true;
  }
  patch.publicServer = {
    id: server.id || `${server.host}:${server.port}`,
    name: server.name || `${server.host}:${server.port}`,
    host: server.host,
    port: server.port,
    mod: server.mod || null,
    protected: Boolean(server.protected),
  };
  if (
    slug === "openra" &&
    server.mod &&
    (OPENRA_MODS as readonly string[]).includes(server.mod)
  ) {
    patch.openRaMod = server.mod as OpenRaModSlug;
  }
  const original=doc.toObject();
  if(launchSelection(original)!==launchSelection({...original,...patch})){
    doc=await changeTarget(doc,patch,false);
    if(!doc)return retrySelection;
  }
  trackPartyEvent("party_public_server_set", {
    partyId: String(doc._id),
    gameSlug: slug,
    userId: leaderId,
    host: server.host,
    port: server.port,
  });

  if (slug === "arma-cold-war-assault-remastered") {
    const result = await partyReply(doc);
    return { ...result, party: await attachConfigSync(result.party, leaderId, { doc: doc.toObject(), fresh: true }) };
  }
  return partyReply(doc);
}

export async function setPartyEdition(
  partyId: string,
  leaderId: string,
  editionSlug: string | null
): Promise<{ party: PartyPayload; status: 200 } | { error: string; status: 400 | 403 | 404 }> {
  const loaded = await loadPartyAsLeader(partyId, leaderId, "Only the leader can change the edition");
  if ("error" in loaded) return loaded;
  let doc = loaded.doc;
  if(doc.tournamentMatchId)return {error:"The tournament sets the edition for this match.",status:400};
  if (!doc.gameSlug) {
    return { error: "Pick a game first", status: 400 };
  }

  const game = await getGame(String(doc.gameSlug), { includeTesting: true });
  if (!game) return { error: "Game not found", status: 404 };

  const slug = typeof editionSlug === "string" ? editionSlug.trim() : "";
  if (doc.gameSlug === "stalker-anomaly" && slug !== "xrrazom-slim")
    return { error: "Choose xrRazom Slim for an Anomaly party.", status: 400 };
  if (doc.gameSlug === "star-wars-dark-forces-remaster" && slug !== "co-op-edition")
    return { error: "Choose the Co-op Edition for a Dark Forces party.", status: 400 };
  if (slug || requiredPartyEditionSlug(game.slug) || hasSteamPartyClients(game.slug)) {
    const editions = await listEditionsForGame(game);
    if (slug && !editions.some((edition) => edition.slug === slug)) {
      return { error: "Edition not found", status: 404 };
    }
    if (!partyEditionOptions(editions, game.slug).some(edition => edition.slug === (slug || "official"))) {
      return { error: "Choose an edition that supports this party.", status: 400 };
    }
  }

  const previousEdition = doc.editionSlug || null;
  const newEdition = slug || null;
  if (previousEdition !== newEdition) {
    const gameSlug=String(doc.gameSlug);
    const hostMode=isValidHostMode(gameSlug,doc.hostMode,newEdition)?doc.hostMode:defaultHostMode(gameSlug,newEdition);
    doc=await changeTarget(doc,{editionSlug:newEdition,versionSelectedByHost:true,
      hostMode,openRaMod:null,savedWorldId:null,keepWorld:false},true);
    if(!doc)return retrySelection;
  } else {
    // Explicit confirmation of the current edition unlocks the guest install action.
    if(!doc.versionSelectedByHost){
      doc=await Party.findOneAndUpdate(selectionFilter(doc),
        {$set:{versionSelectedByHost:true,lastActivity:new Date()}},{returnDocument:"after"});
      if(!doc)return retrySelection;
    }
  }
  preloadPartyGame(doc);

  trackPartyEvent("party_edition_set", {
    partyId: String(doc._id),
    gameSlug: String(doc.gameSlug || "") || null,
    editionSlug: slug || null,
    userId: leaderId,
  });
  const plain = doc.toObject() as Record<string, unknown>;
  const serialized = await partyPayloadForDoc(plain, { gameTitle: game.title });
  return {
    // The edition is what config-sync compares against, so this read must see
    // the write above rather than the value cached moments before it.
    party: await attachConfigSync(serialized, leaderId, { doc: plain, fresh: true }),
    status: 200,
  };
}

/**
 * Which of Red Alert / Tiberian Dawn / Dune 2000 an OpenRA party is playing.
 *
 * OpenRA's "official" edition is one client covering all three, so there is
 * no edition slug to infer this from — without an explicit choice a joiner's
 * launcher always assumed "ra" and got rejected by any other mod's server
 * with "the server is running an incompatible mod". See openRaMod.ts.
 */
export async function setPartyOpenRaMod(
  partyId: string,
  leaderId: string,
  mod: string | null
): Promise<{ party: PartyPayload; status: 200 } | { error: string; status: 400 | 403 | 404 }> {
  const loaded = await loadPartyAsLeader(partyId, leaderId, "Only the leader can change this");
  if ("error" in loaded) return loaded;
  let doc = loaded.doc;
  if (doc.gameSlug !== "openra") {
    return { error: "Not an OpenRA party", status: 400 };
  }

  const value = typeof mod === "string" ? mod.trim() : "";
  if (value && !(OPENRA_MODS as readonly string[]).includes(value)) {
    return { error: "Invalid mod", status: 400 };
  }

  const previousMod = doc.openRaMod || null;
  const newMod = (value || null) as OpenRaModSlug | null;
  if (previousMod !== newMod) {
    if(!openRaEditionAllowsStockModPicker(doc.editionSlug))return {error:"This edition sets its own game rules",status:400};
    doc=await changeTarget(doc,{openRaMod:newMod},true);
    if(!doc)return retrySelection;
  }

  trackPartyEvent("party_openra_mod_set", {
    partyId: String(doc._id),
    userId: leaderId,
    openRaMod: value || null,
  });
  const plain = doc.toObject() as Record<string, unknown>;
  const serialized = await partyPayloadForDoc(plain, { gameTitle: "OpenRA" });
  return {
    party: await attachConfigSync(serialized, leaderId, { doc: plain }),
    status: 200,
  };
}

/** Enabling the room never connects a device or requests microphone access. */
export async function enablePartyVoice(partyId: string, leaderId: string) {
  const loaded = await loadPartyAsLeader(partyId, leaderId, "Only the leader can enable party voice.");
  if ("error" in loaded) return loaded;
  if (!mediaEnabled()) return { error: "In-app voice is unavailable.", status: 400 } as const;
  const doc = loaded.doc;
  doc.voiceEnabled = true;
  doc.lastActivity = new Date();
  await doc.save();
  return partyReply(doc);
}

export async function setPartyName(
  partyId: string,
  leaderId: string,
  name: string | null
): Promise<{ party: PartyPayload; status: 200 } | { error: string; status: 400 | 403 | 404 }> {
  const loaded = await loadPartyAsLeader(partyId, leaderId, "Only the leader can rename the party");
  if ("error" in loaded) return loaded;
  const doc = loaded.doc;

  doc.name = normalizePartyName(name);
  doc.lastActivity = new Date();
  await doc.save();
  if (doc.discord?.voiceChannelId) {
    await renamePartyDiscordVoice(doc, doc.name);
  }

  return partyReply(doc);
}

/* ─── visibility (4F) ────────────────────────────────────────────────────── */

export async function setVisibility(
  partyId: string,
  leaderId: string,
  visibility: PartyVisibility,
  password?: string
): Promise<{ party: PartyPayload; status: 200 } | { error: string; status: 400 | 403 | 404 }> {
  const loaded = await loadPartyAsLeader(partyId, leaderId, "Only the leader can change visibility");
  if ("error" in loaded) return loaded;
  const doc = loaded.doc;
  if (doc.eventId && visibility !== "event") {
    return { error: "Event parties must stay on event visibility", status: 400 };
  }

  if (visibility === "password") {
    if (String(password || "").length < 4) {
      return { error: "Password must be at least 4 characters", status: 400 };
    }
    doc.passwordSalt = randomBytes(16).toString("hex");
    doc.passwordHash = hashPartyPassword(String(password), doc.passwordSalt);
  } else {
    doc.passwordSalt = null;
    doc.passwordHash = null;
  }
  if (doc.visibility !== visibility) doc.set("roomVisitors", []);
  doc.visibility = visibility;
  doc.lastActivity = new Date();
  await doc.save();

  return partyReply(doc);
}

/* ─── ready toggle (4G) ──────────────────────────────────────────────────── */

export async function setReady(
  partyId: string,
  userId: string,
  ready: boolean,
  selection?:string
): Promise<{ party: PartyPayload; status: 200 } | { error: string; status: 400 | 404 | 409 }> {
  await dbConnect();

  const doc = await Party.findById(partyId);
  if (!doc) return { error: "Party not found", status: 404 };
  if (!doc.gameSlug) {
    return { error: "Pick a game before ready-up", status: 400 };
  }
  if (doc.status === "ended" || doc.status === "launching" || doc.status === "playing") {
    return { error: "Cannot change ready state now", status: 400 };
  }

  const member = doc.members.find(
    (m: { userId: unknown }) => String(m.userId) === userId
  );
  if (!member) {
    return { error: "Not in this party", status: 400 };
  }

  if(selection!==undefined && selection!==launchSelection(doc.toObject()))return changedSelection;

  // Compute status from the updated roster inside the same atomic write.
  // Never save an old array position after someone leaves or changes games.
  const current=await Party.findOneAndUpdate({
    ...selectionFilter(doc),status:{$in:["forming","ready"]},"members.userId":member.userId
  },[
    {$set:{lastActivity:"$$NOW",members:{$map:{input:"$members",as:"player",in:{
      $cond:[{$eq:["$$player.userId",member.userId]},{$mergeObjects:["$$player",{ready}]},"$$player"]
    }}}}},
    {$set:{status:{$cond:[{$allElementsTrue:[{$map:{input:"$members",as:"player",in:{$eq:["$$player.ready",true]}}}]},"ready","forming"]}}}
  ],{updatePipeline:true,returnDocument:"after"});
  if(!current)return changedSelection;
  return {
    party: await partyPayloadForDoc(provisionPartyConnectInBackground(current,current.toObject())),
    status: 200,
  };
}
