"use strict";
const { isIPv4 } = require("node:net");

function address(ip) {
  if (
    typeof ip !== "string" ||
    !isIPv4(ip) ||
    /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(
      ip,
    ) ||
    Number(ip.split(".")[0]) >= 224
  )
    throw Error("Enter a public IPv4 address.");
  return ip + "/32";
}
async function network({ d, input, api, instance, aws, approve }) {
  if (
    !d ||
    d.id !== input.id ||
    d.imported ||
    !d.arn ||
    !d.bound ||
    d.deleting ||
    d.os !== "ubuntu" ||
    d.stage !== "connected"
  )
    throw Error("Select a connected Ubuntu deployment created by Orbit.");
  const owner = address(d.ip);
  const { catalog: games, endpoints, primary } = require("./gamePorts");
  const gameFor = (p) =>
    Object.keys(games).find(
      (slug) =>
        p >= games[slug].port &&
        p < games[slug].port + (games[slug].rooms ?? 10),
    );
  const valid = (p) => Number.isInteger(p) && !!gameFor(p);
  const bindings = p => endpoints(gameFor(p), p);
  async function read() {
    const account = await api({ op: "list" });
    const m = account.machines.find((m) => m.id === d.id && m.pairedAt);
    if (!m) throw Error("Reconnect the machine first.");
    const x = await instance(d);
    if (!x || x.state?.name !== "running" || x.publicIpAddress !== d.address)
      throw Error("Deployment address changed.");
    const { portStates } = await aws(d.region, "get-instance-port-states", {
      instanceName: d.name,
    });
    const rules = {},
      seen = new Set();
    for (const r of portStates.filter((r) => r.state === "open")) {
      if (
        !primary.has(r.fromPort + ":" + r.protocol) ||
        r.fromPort !== r.toPort ||
        r.ipv6Cidrs?.length ||
        r.cidrListAliases?.length ||
        seen.has(r.fromPort + ":" + r.protocol) ||
        !r.cidrs?.includes(owner) ||
        !r.cidrs.every((c) => address(c.split("/")[0]) === c)
      )
        throw Error(
          "Custom AWS firewall rules detected. Manage these rules in Lightsail.",
        );
      seen.add(r.fromPort + ":" + r.protocol);
      const base = primary.get(r.fromPort + ":" + r.protocol);
      const cidrs = [...r.cidrs].sort();
      if (
        rules[base] &&
        JSON.stringify(rules[base]) !== JSON.stringify(cidrs)
      )
        throw Error(
          "Custom AWS firewall rules detected. TCP and UDP access differ.",
        );
      rules[base] = cidrs;
    }
    for (const port of Object.keys(rules))
      if (
        !bindings(Number(port)).every(e => seen.has(e.port + ":" + e.protocol))
      )
        throw Error(
          "Custom AWS firewall rules detected. Missing TCP or UDP access.",
        );
    if (!rules[27960])
      throw Error("Owner access changed. Check Lightsail networking.");
    return { rules, caps: m.capabilities };
  }
  const { rules, caps } = await read();
  const p = input.port;
  if (!valid(p) || !bindings(p).length) throw Error("Select a game port.");
  const guests =
    rules[p]?.filter((c) => c !== owner).map((c) => c.split("/")[0]) ?? [];
  if (input.op === "cloudGuests") {
    const review = await api({ op: "guestReview", id: d.id, port: p }).catch(
      () => null,
    );
    return {
      guests,
      requests: review?.requests ?? [],
      reviewUnavailable: !review,
      enabled: !!rules[p],
      owner: d.ip,
    };
  }
  if (
    !Array.isArray(input.guests) ||
    input.guests.length > 15 ||
    typeof input.enabled !== "boolean" ||
    (!input.enabled && (p === 27960 || input.guests.length))
  )
    throw Error("Check the guest list.");
  const next = structuredClone(rules);
  if (input.enabled) {
    const game = gameFor(p);
    if (
      !(caps?.games ?? ["openarena"]).includes(game) ||
      p - games[game].port >= (caps?.rooms ?? 1)
    )
      throw Error("This server is unavailable on the connected agent.");
    next[p] = [...new Set([owner, ...input.guests.map(address)])].sort();
  } else delete next[p];
  const signature = JSON.stringify(rules);
  if (signature === JSON.stringify(next))
    return { message: "These rules are already active." };
  if (
    !approve ||
    !(await approve(
      d,
      p,
      next[p] ?? [],
      rules[p] ?? [],
      bindings(p).map(e => e.protocol.toUpperCase()).join(" + "),
      bindings(p).map(e => e.protocol.toUpperCase() + " " + e.port).join(", "),
    ))
  )
    return { message: "Cancelled. No changes made." };
  const latest = await read();
  if (input.enabled && !(latest.caps?.games ?? ["openarena"]).includes(gameFor(p)))
    throw Error("Game availability changed. Refresh the deployment.");
  if (JSON.stringify(latest.rules) !== signature)
    throw Error("Firewall changed. Reload access before editing.");
  if (input.requested?.length) {
    const current = await api({ op: "guestReview", id: d.id, port: p });
    if (!input.requested.every((ip) => current?.requests?.includes(ip)))
      throw Error("A party request expired or was withdrawn. Refresh access.");
  }
  await aws(d.region, "put-instance-public-ports", {
    instanceName: d.name,
    portInfos: Object.entries(next).flatMap(([port, cidrs]) =>
      bindings(Number(port)).map(({protocol, port: endpoint}) => ({
        protocol,
        fromPort: endpoint,
        toPort: endpoint,
        cidrs,
        ipv6Cidrs: [],
      })),
    ),
  });
  if (JSON.stringify((await read()).rules) !== JSON.stringify(next))
    throw Error(
      "The change was submitted. Refresh to verify access in Lightsail.",
    );
  return {
    message:
      "Network access verified. Guest access stays active until removed.",
  };
}
module.exports = { network };
