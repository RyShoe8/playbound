import net from "node:net";

const LIMIT = 128 * 1024;

function readLength(buffer, start) {
  let value = 0;
  for (let i = 0; i < 3; i++) {
    if (start + i >= buffer.length) return null;
    const byte = buffer[start + i];
    value += (byte & 127) * 128 ** i;
    if (!(byte & 128)) {
      if (value > LIMIT) throw new Error("Oversized Minecraft status");
      return { value, next: start + i + 1 };
    }
  }
  throw new Error("Invalid Minecraft status length");
}

export async function queryMinecraftJava(port) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  const host = Buffer.from("127.0.0.1");
  // Handshake with protocol -1, next state Status. Follow with Status Request and Ping.
  const handshake = Buffer.concat([Buffer.from([0, 255, 255, 255, 255, 15, host.length]), host,
    Buffer.from([port >> 8, port & 255, 1])]);
  return new Promise(resolve => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    const finish = result => { clearTimeout(timer); socket.destroy(); resolve(result); };
    const timer = setTimeout(() => finish(null), 2500);
    socket.once("error", () => finish(null));
    socket.once("close", () => finish(null));
    socket.once("connect", () => socket.write(Buffer.concat([
      Buffer.from([handshake.length]), handshake, Buffer.from([1, 0, 9, 1]), Buffer.alloc(8),
    ])));
    let response = Buffer.alloc(0);
    socket.on("data", chunk => {
      if (response.length + chunk.length > LIMIT + 32) return finish(null);
      response = Buffer.concat([response, chunk]);
      try {
        const frame = readLength(response, 0);
        if (!frame || response.length < frame.next + frame.value) return;
        if (response[frame.next] !== 0) return finish(null);
        const length = readLength(response, frame.next + 1);
        if (!length || length.next + length.value !== frame.next + frame.value) return finish(null);
        const { players } = JSON.parse(response.toString("utf8", length.next, length.next + length.value));
        if (!Number.isSafeInteger(players?.online) || !Number.isSafeInteger(players.max) ||
            players.online < 0 || players.max < 1) return finish(null);
        finish({ players: players.online, maxPlayers: players.max, bots: 0 });
      } catch { finish(null); }
    });
  });
}
