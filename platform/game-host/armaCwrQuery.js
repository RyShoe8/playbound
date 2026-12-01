/** Remastered's PapaBear UDP enumeration, not classic OFP/GameSpy.
 * Wire layout: BohemiaInteractive/CWR mserver/Client/src/{framing,codec}.rs.
 */
import dgram from 'node:dgram';
import { randomBytes } from 'node:crypto';

export function cwrCrc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (~crc) >>> 0;
}

export function frameCwrPacket(body, serial) {
  const packet = Buffer.alloc(24 + body.length);
  packet.writeUInt16LE(packet.length, 0);
  packet.writeUInt16LE(0x801, 2);
  packet.writeUInt32LE(serial, 8);
  body.copy(packet, 24);
  packet.writeUInt32LE(cwrCrc32(packet), 4);
  return packet;
}

export function parseCwrReply(packet, serial) {
  if (!Buffer.isBuffer(packet) || ![352, 434, 458].includes(packet.length)) return null;
  if (packet.readUInt16LE(0) !== packet.length || !(packet.readUInt16LE(2) & 1)) return null;
  const clean = Buffer.from(packet);
  clean.writeUInt32LE(0, 4);
  if (cwrCrc32(clean) !== packet.readUInt32LE(4)) return null;
  const body = packet.subarray(24);
  if (body.readUInt32LE(0) !== 0xfff1e8ac || body.readUInt32LE(324) !== serial) return null;
  // NetworkServer::Init/GetMaxPlayers adds two transport-reserved slots.
  // They are not playable seats; the wire player count already excludes them.
  const players = body.readInt32LE(320), maxPlayers = body.readInt32LE(312) - 2;
  const version = body.readInt32LE(260);
  if (version < 300 || players < 0 || maxPlayers < 1 || maxPlayers > 1024 || players > maxPlayers) return null;
  const string = (offset, size) => body.subarray(offset, offset + size).toString('utf8').split('\0')[0];
  return { players, maxPlayers, bots: null, name: string(4, 256), map: string(268, 40),
    version, mod: body.length >= 410 ? string(328, 80) : null, port: body.readUInt16LE(318) };
}

export function queryArmaCwr(port, host = '127.0.0.1', timeoutMs = 2500) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) return Promise.resolve(null);
  return new Promise((resolve) => {
    const socket = dgram.createSocket('udp4');
    const serial = randomBytes(4).readUInt32LE(0);
    let finished = false;
    const done = (result) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try { socket.close(); } catch { /* connect may have failed */ }
      resolve(result);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    socket.on('error', () => done(null));
    socket.on('message', (packet) => {
      const result = parseCwrReply(packet, serial);
      if (result && result.port === port) done(result);
    });
    // A connected UDP socket accepts replies only from this address and port.
    socket.connect(port, host, () => {
      if (finished) return;
      const body = Buffer.alloc(8);
      body.writeUInt32LE(0xeee191ae, 0);
      socket.send(frameCwrPacket(body, serial), (error) => { if (error) done(null); });
    });
  });
}
