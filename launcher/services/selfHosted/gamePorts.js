"use strict";
const catalog = { ...require("./games.json"), ...require("./forgeGames.json") };

// Only the reviewed public endpoints belong in a guest rule. Reservations may
// include gaps, internal control sockets and ports for a different protocol.
function endpoints(game, port) {
  const spec = catalog[game];
  if (!Number.isInteger(port) || !spec || port < spec.port ||
      port >= spec.port + (spec.rooms ?? 10)) throw Error("Unknown game port.");
  const rules = spec.access ?? (spec.tcp ? ["tcp"] : spec.both ? ["udp", "tcp"] : ["udp"]);
  return rules.map(rule => {
    const [protocol, offset = "0"] = rule.split("+");
    return { protocol, port: port + Number(offset) };
  });
}

const primary = new Map();
for (const [game, spec] of Object.entries(catalog)) {
  for (let i = 0; i < (spec.rooms ?? 10); i++) {
    const port = spec.port + i;
    for (const endpoint of endpoints(game, port)) {
      const key = endpoint.port + ":" + endpoint.protocol;
      if (primary.has(key)) throw Error("Conflicting game endpoint " + key);
      primary.set(key, port);
    }
  }
}
module.exports = { catalog, endpoints, primary };
