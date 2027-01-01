// Only protocols exercised by the two halves of the private operator test.
const sourceGames = new Set(["dystopia", "zombie-panic-source", "pirates-vikings-and-knights-ii", "pre-fortress-2"]);
const supported = new Set([...sourceGames, "sven-co-op", "srb2", "cs2d", "soldat", "nazi-zombies-portable"]);
export function clientEndpoint(slug) {
  if (!supported.has(slug)) throw Error("Unsupported private client");
  // Use distinct loopback endpoints on both sides for Source.
  return sourceGames.has(slug)
    ? { address: "127.0.0.2", port: 39632 }
    : { address: "127.0.0.1", port: 39631 };
}

// SSH provides a byte stream. Frame individual UDP payloads without logging
// player data or using the stream to choose the destination of a packet.
export function forwardDatagram(output, message) {
  if (!message.length || message.length > 65507 || output.writableNeedDrain) return false;
  const header = Buffer.alloc(2);
  header.writeUInt16BE(message.length);
  output.write(Buffer.concat([header, message]));
  return true;
}

export function receiveDatagrams(send, onError) {
  let remainder = Buffer.alloc(0);
  return chunk => {
    if (!remainder) return;
    const data = remainder.length ? Buffer.concat([remainder, chunk]) : chunk;
    let offset = 0;
    while (offset + 2 <= data.length) {
      const size = data.readUInt16BE(offset);
      if (!size || size > 65507) {
        remainder = null;
        return onError(Error("Invalid datagram size"));
      }
      if (offset + size + 2 > data.length) break;
      send(data.subarray(offset + 2, offset + size + 2));
      offset += size + 2;
    }
    remainder = data.subarray(offset);
  };
}
