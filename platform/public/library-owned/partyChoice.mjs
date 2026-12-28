// A general invite has no requested title. An invitation from a match must
// keep the intended title (including imports) and edition throughout.
export function assertPartyChoice(party, game, edition, imported) {
  if (!game && !imported) return;
  const build = (key) => (!key || ["official", "default", "__base__"].includes(key) ? "official" : key);
  if (
    (party.gameSlug || "") !== (game || "") ||
    (party.importedSlug || "") !== (imported || "") ||
    build(party.editionSlug) !== build(edition)
  ) {
    throw Error("Your party has a different game or edition. Open the party to review it before inviting.");
  }
}
export function planKey(at, game, edition, imported) {
  return game || imported ? JSON.stringify([at, game, edition, imported]) : String(at);
}

// Each mounted account owns its drafts. Retrying a lost response keeps the
// request ID. A different group, time, game or edition gets a fresh ID.
export function partyPlanner(create, send) {
  const drafts = new Map();
  async function plan(at, choice = {}, group = []) {
    const { gameSlug, editionSlug, imported, title } = choice;
    const key = JSON.stringify([planKey(at, gameSlug, editionSlug, imported), title, [...group].sort()]);
    if (!(at > Date.now())) throw Error("Choose a future time to schedule a party.");
    let draft = drafts.get(key);
    if (!draft) {
      const label = title?.trim() || "Play together with friends";
      draft = {
        request: crypto.randomUUID(),
        sent: new Set(),
        details: {
          title: label.length < 3 ? label + " party" : label.slice(0, 150),
          gameSlug: gameSlug || null,
          editionSlug: editionSlug || null,
          startsAt: new Date(at).toISOString(),
          endsAt: new Date(at + 7200000).toISOString(),
        },
      };
      drafts.set(key, draft);
    }
    if (draft.id) return draft;
    if (draft.creating) return draft.creating;
    draft.creating = (async () => {
      const { event } = await create({
        ...draft.details,
        planRequestId: draft.request,
        plannedParty: true,
        eventType: "party",
        visibility: "unlisted",
        hostType: "community",
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      if (
        !event?.id ||
        event.eventType !== "party" ||
        event.visibility !== "unlisted" ||
        Object.entries(draft.details).some(([field, value]) => (event[field] ?? null) !== value)
      ) {
        throw Error("This party has different details. Check the plan before inviting.");
      }
      draft.id = event.id;
      return draft;
    })();
    try {
      return await draft.creating;
    } finally {
      draft.creating = undefined;
    }
  }
  async function invite(draft, friendId) {
    if (draft.sent.has(friendId)) return;
    const time = new Date(draft.details.startsAt);
    if (time.getTime() <= Date.now()) throw Error("That start time has passed. Choose a new time.");
    const when = time.toLocaleString([], {
      weekday: "short",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    });
    await send({
      friendId,
      eventId: draft.id,
      plan: draft.details,
      message: "Join my party on " + when + ". Open the invitation to RSVP.",
    });
    draft.sent.add(friendId);
  }
  return { plan, invite };
}

function editionLabel(slug) {
  if (!slug || ["__base__", "default", "official"].includes(slug)) return null;
  return slug.replace(/[-_]+/g, " ").replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

// Only live party readiness can confirm the current device is ready.
export function partyHighlight(active, plan, now) {
  if (active?.id && active.status !== "ended") {
    const edition = active.configSync?.editionName || editionLabel(active.editionSlug);
    return {
      kind: "party",
      id: active.id,
      label: "Your party",
      title: active.gameTitle || active.name || "Choose a game",
      detail: [edition, active.readiness?.headline || "Check setup in the lobby"].filter(Boolean).join(" · "),
      action: "Open your party",
    };
  }
  if (!plan?.id || !now) return null;
  const start = Date.parse(plan.startsAt),
    end = Date.parse(plan.endsAt);
  if (!Number.isFinite(start) || !(end > now && end > start) || start > now + 6 * 3600000) return null;
  const minutes = Math.ceil((start - now) / 60000);
  const label = minutes <= 0 ? "Happening now" : minutes < 60 ? "Starts in " + minutes + " min" : "Up next";
  const when = new Date(start).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
  const labelEdition = editionLabel(plan.editionSlug);
  const edition =
    labelEdition && !plan.title.toLowerCase().includes(labelEdition.toLowerCase()) ? labelEdition : null;
  return {
    kind: "plan",
    id: plan.id,
    label,
    title: plan.title,
    detail: [when, edition].filter(Boolean).join(" · "),
    action: "View plan",
  };
}

// A library match describes files, never a player's readiness on this PC.
export function partyBlocker(files, edition) {
  if (!files || typeof files.hasGame !== "boolean") return "Checking game…";
  if (!files.hasGame) return "Needs game";
  if (edition && !["__base__", "official", "default"].includes(edition) && !files.hasEdition)
    return files.hasEdition === false ? "Needs edition" : "Checking edition…";
  if (files.missingMods?.length) return "Missing mods · " + files.missingMods.length;
  if (files.versionGaps?.length) return "Check version";
  return "";
}
