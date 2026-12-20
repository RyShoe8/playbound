"use strict";
const { createSocket } = require("node:dgram");
const { randomBytes } = require("node:crypto");
const { isIPv4 } = require("node:net");
// Only called for an owner-verified Lightsail deployment, using the address
// freshly returned by AWS. Ports are restricted to the managed game catalog.
function checkOpenArena(
  address,
  socketFactory = createSocket,
  deadline = 3000,
  port = 27960,
) {
  const games = require("./games.json");
  const inRange = (base) =>
    Number.isInteger(port) && port >= base && port < base + 10;
  const tee = inRange(games.teeworlds.port);
  const race = inRange(games["teeworlds:ddnet"].port);
  if (!tee && !race && !inRange(games.openarena.port))
    throw Error("Unsupported game port.");
  if (
    !isIPv4(address) ||
    /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|22[4-9]|23\d|24\d|25\d)\./.test(
      address,
    )
  )
    throw Error("No public IPv4 address on this server.");
  const challenge = randomBytes(12).toString("hex");
  const token = randomBytes(4);
  const request = race
    ? Buffer.concat([
        Buffer.alloc(10, 255),
        Buffer.from("gie3"),
        token.subarray(0, 1),
      ])
    : tee
      ? Buffer.concat([
          Buffer.from("040000ffffffff05", "hex"),
          token,
          Buffer.alloc(507),
        ])
      : Buffer.concat([
          Buffer.alloc(4, 255),
          Buffer.from("getstatus " + challenge + "\n"),
        ]);
  return new Promise((resolve) => {
    const socket = socketFactory("udp4");
    let finished = false;
    const timer = setTimeout(() => done(false), deadline);
    function done(result) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try {
        socket.close();
      } catch {
        /* Already closed */
      }
      resolve(result);
    }
    socket.on("error", () => done(false));
    let sent = false;
    socket.on("message", (packet, peer) => {
      if (finished || peer.address !== address || peer.port !== port) return;
      if (race) {
        const prefix = Buffer.concat([
          Buffer.alloc(10, 255),
          Buffer.from("inf3"),
        ]);
        if (!packet.subarray(0, 14).equals(prefix)) return;
        const fields = packet.subarray(14).toString("utf8").split("\0");
        if (
          fields.length >= 10 &&
          fields[0] === String(token[0]) &&
          games["teeworlds:ddnet"].maps.includes(fields[3])
        )
          done(true);
        return;
      }
      if (tee) {
        if (
          !sent &&
          packet.length >= 12 &&
          packet[7] === 5 &&
          packet.subarray(3, 7).equals(token)
        ) {
          sent = true;
          const info = Buffer.concat([
            Buffer.from([33]),
            packet.subarray(8, 12),
            token,
            Buffer.from("ffffffff6769653301", "hex"),
          ]);
          socket.send(info, port, address, (error) => {
            if (error) done(false);
          });
        } else if (
          sent &&
          packet.subarray(1, 5).equals(token) &&
          packet.subarray(13, 18).equals(Buffer.from("696e663301", "hex"))
        ) {
          const fields = packet.subarray(18).toString("latin1").split("\0");
          if (fields.length >= 6 && games.teeworlds.maps.includes(fields[3]))
            done(true);
        }
        return;
      }
      if (packet.length < 20 || packet.readInt32LE(0) !== -1) return;
      const [type, info] = packet.subarray(4).toString("latin1").split(/\r?\n/);
      if (type !== "statusResponse" || !info) return;
      const fields = info.split("\\");
      for (let i = 1; i + 1 < fields.length; i += 2)
        if (fields[i] === "challenge" && fields[i + 1] === challenge)
          return done(true);
    });
    try {
      socket.send(request, port, address, (error) => {
        if (error) done(false);
      });
    } catch {
      done(false);
    }
  });
}
module.exports = { checkOpenArena };
