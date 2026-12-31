import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { hostModesFor } from "@/lib/multiplayer/hostModes";
import { QUERY_BY_GAME } from "@/lib/communityHosting/occupancySources";
import { listServerBrowserSlugs } from "./browserGames";
import { pulseGames, pulseDirectory, pulseMod, supportsPulseSelection } from "./pulseCoverage";
import { eligiblePulseServers, partyServerList, publicEndpoint } from "./pulseCandidates";
import type { GameServer } from "./types";

const launcher = createRequire(import.meta.url)("../../../../launcher/services/connectArgs.js");
const now = Date.now();
const fresh = new Date(now).toISOString();
const room: GameServer = { id:"one", host:"8.8.8.8", port:27015, name:"Server",
  players:5, maxPlayers:12, map:null, gameType:null, location:null, protected:false };
function candidates(slug: string, edition: string, ...servers: GameServer[]) {
  return eligiblePulseServers(slug, edition, { supported:true, updatedAt:fresh, servers }, now);
}

describe("Every public join route", () => {
  it("separates TF2 clients without removing protected or empty rooms from manual selection", () => {
    const open = { ...room, sourceType: "playbound_hosted" as const, editionSlug: "open-fortress", protected: true };
    const classified = { ...open, editionSlug: "tf2-classified", players: 0 };
    const rows = [room, open, classified];
    expect(partyServerList("team-fortress-2", null, rows)).toBe(rows);
    expect(partyServerList("team-fortress-2", "official", rows)).toEqual([room]);
    expect(partyServerList("team-fortress-2", "open-fortress", rows)).toEqual([open]);
    expect(partyServerList("team-fortress-2", "tf2-classified", rows)).toEqual([classified]);
    expect(partyServerList("wolfenstein-enemy-territory", "et-legacy", [room])).toEqual([room]);
  });

  it("separates the Teeworlds and DDNet wire protocols even on untagged directory rows", () => {
    const six = { ...room, gameVersion: "tw-0.6" };
    const seven = { ...room, gameVersion: "tw-0.7" };
    const rows = [room, six, seven];
    expect(partyServerList("teeworlds", "ddnet", rows)).toEqual([six]);
    expect(partyServerList("teeworlds", "official", rows)).toEqual([seven]);
  });
  it("accounts for games with both a server source and a launcher join", () => {
    const games = pulseGames().map(g => g.slug);
    const skipped = new Set(["srb2kart", // the master only lists addresses
      "triplea", // one global lobby
    ]);
    const missing = [...new Set([...listServerBrowserSlugs(), ...Object.keys(QUERY_BY_GAME)])]
      .filter(slug => launcher.clientConnectArgs(slug)?.length && !skipped.has(slug) &&
        !games.includes(slug) && !supportsPulseSelection(slug));
    expect(missing).toEqual([]);
  });

  for (const {slug, directory, hosted} of pulseGames()) {
    for (const edition of [...directory,...hosted]) {
      it(slug+" / "+edition+" has a real join command, public party mode and matching room", () => {
        const args = launcher.clientConnectArgs(slug,edition);
        expect(args?.join(" ")).toContain("{host}");
        expect(args.join(" ")).toContain("{port}");
        expect(hostModesFor(slug,edition)).toContain("public");
        const mod = pulseMod(slug,edition);
        const server:GameServer = { ...room, gameSlug:slug, acceptingPlayers:true, mod,
          gameType: slug === "0ad" ? "A27 · init" : slug === "luanti" ? (edition === "voxelibre" ? "mineclone2" : edition) : null };
        if (slug === "space-station-14") server.id = "ss14://8.8.8.8:27015";
        if (slug === "teeworlds") server.gameVersion = edition === "ddnet" ? "tw-0.6" : "tw-0.7";
        if (slug === "arma-cold-war-assault-remastered" && edition !== "official") {
          server.editionSlug = edition;
          server.mod = edition === "fdfmod" ? "fdf-mod-1.3" : "csla-2.2";
        }
        if (!pulseDirectory(slug,edition)) {
          expect(candidates(slug,edition,server)).toEqual([]);
          Object.assign(server,{ sourceType:"playbound_hosted", editionSlug:edition, populationCheckedAt:fresh });
        }
        expect(candidates(slug,edition,server)).toEqual([server]);
        expect(candidates(slug,edition,{...server,protected:true},{...server,editionSlug:"other"},
          {...server,gameType:"steam-concurrent"},{...server,players:0},{...server,acceptingPlayers:false})).toEqual([]);
        const expanded = launcher.applyConnectTemplates(args,server,edition).join(" ");
        expect(expanded).toContain(server.host);
        expect(expanded).toContain("27015");
        if (mod) expect(expanded).toContain("Game.Mod="+mod);
      });
    }
  }

  it("does not substitute a different edition, mod, server protocol or secure URL", () => {
    for (const [slug,ed] of [["morrowind","openmw"],["team-fortress-2","open-fortress"],
      ["teeworlds","ddnet"],["counter-strike-2","csgo-legacy"],["freedoom","gzdoom"],
      ["star-wars-jedi-knight-ii","the-ladder"],["rollercoaster-tycoon","official"],
      ["luanti","voxelibre"], ["space-station-14","official"]]) {
      expect(candidates(slug,ed,{...room,id:"ss14s://8.8.8.8",gameVersion:"tw-0.7",gameType:"exile"})).toEqual([]);
    }
    expect(candidates("arma-cold-war-assault-remastered","official",{...room,mod:"uninstalled"})).toEqual([]);
    expect(candidates("openttd","official",{...room,host:"+123456"})).toEqual([]);
  });
  it("rejects private endpoints, nicknames and aggregate counts without a party", () => {
    for (const host of ["192.168.1.3","localhost","1.local","10.0.0.1","steam","alias","001.2.3.4","example.org/foo"]) {
      expect(publicEndpoint(host)).toBe(false);
    }
    expect(publicEndpoint("arena-us.hypersomnia.io")).toBe(true);
    expect(candidates("counter-strike-2","official",{...room,id:"steam-concurrent:730"})).toEqual([]);
  });
});
