import { describe, expect, it } from "vitest";
import { parseTeeworldsServers } from "./teeworlds";
import { eligiblePulseServers, partyServerList } from "../pulseCandidates";
import { MAX_SERVERS } from "../types";

describe("Teeworlds master server parser", () => {
  it.each([false, true])("keeps one population and joins using the selected port, reverse=%s", reverse => {
    const addresses = ["tw-0.6+udp://8.8.8.8:8303", "tw-0.7+udp://8.8.8.8:8304"];
    const rows = parseTeeworldsServers([{
      addresses: ["invalid", ...(reverse ? addresses.reverse() : addresses)],
      info: {name:"Dual", clients:[{}], max_players:12},
    }]);
    expect(rows).toHaveLength(1);
    const now = Date.now();
    const result = { supported:true, servers:rows, updatedAt:new Date(now).toISOString() };
    for (const [client, gameVersion, port] of [["ddnet", "tw-0.6", 8303], ["official", "tw-0.7", 8304]] as const) {
      const room = {id:"8.8.8.8:" + port, port, gameVersion, players:1};
      expect(partyServerList("teeworlds", client, rows)).toMatchObject([room]);
      expect(eligiblePulseServers("teeworlds", client, result, now)).toMatchObject([room]);
    }
  });

  it("keeps a stock room visible when the top page is all DDNet", () => {
    const busy = Array.from({length:MAX_SERVERS}, (_, i) => ({
      addresses:["tw-0.6+udp://8.8.8.8:"+(8303+i)], info:{name:"Busy", clients:[{}]},
    }));
    const rooms = parseTeeworldsServers([...busy, {addresses:["tw-0.7+udp://8.8.8.8:8100"], info:{name:"Stock"}}]);
    expect(rooms).toHaveLength(MAX_SERVERS);
    expect(partyServerList("teeworlds", "official", rooms)).toMatchObject([{name:"Stock"}]);
  });
  it("parses addresses, player counts, map and game type", () => {
    const servers = parseTeeworldsServers([
      {
        addresses: ["tw-0.6+udp://198.51.100.5:8303"],
        location: "eu:de",
        info: {
          name: "PlayBound Teeworlds DM",
          game_type: "dm",
          map: { name: "dm1" },
          max_clients: 16,
          max_players: 16,
          passworded: false,
          clients: [{ name: "Player 1" }, { name: "Player 2" }],
        },
      },
    ]);

    expect(servers).toHaveLength(1);
    expect(servers[0]).toMatchObject({
      id: "198.51.100.5:8303",
      name: "PlayBound Teeworlds DM",
      host: "198.51.100.5",
      port: 8303,
      players: 2,
      maxPlayers: 16,
      map: "dm1",
      gameType: "dm",
      protected: false,
      location: { countryCode: "DE" },
    });
  });

  it("skips servers with invalid addresses or missing name", () => {
    const servers = parseTeeworldsServers([
      { addresses: ["invalid"], info: { name: "Bad Addr" } },
      { addresses: ["udp://198.51.100.5:8303"], info: {} as never },
    ]);
    expect(servers).toEqual([]);
  });
});
