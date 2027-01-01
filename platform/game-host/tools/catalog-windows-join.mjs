// Local operator terminal only. Both paths must be directories under the same
// private staging area. No remote shell fragments from game data or players.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import dgram from "node:dgram";
import { clientEndpoint, forwardDatagram, receiveDatagrams } from "./catalog-datagrams.mjs";

const [host, agent, games, slug, identity] = process.argv.slice(2);
assert.match(host || "", /^(?:[\w.]+@)?[a-zA-Z0-9][a-zA-Z0-9.-]*$/);
for (const dir of [agent, games]) {
  assert.match(dir || "", /^\/opt\/playbound-host\/staging\/[\w-]+(?:\/[\w-]+)+$/);
}
assert.equal(agent.split("/")[4], games.split("/")[4]);
const endpoint = clientEndpoint(slug);
const socket = dgram.createSocket("udp4");
socket.bind(endpoint.port, endpoint.address);
await once(socket, "listening");
const ssh = spawn("ssh", [
  "-T", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes",
  ...(identity ? ["-i", identity] : []), host,
  "systemd-run --wait --pipe --collect --quiet -p User=playbound -p PrivateNetwork=yes",
  "-p PrivateTmp=yes -p NoNewPrivileges=yes -p ProtectSystem=strict -p ProtectHome=yes",
  "-p TemporaryFileSystem=/run -p InaccessiblePaths=/etc/playbound-network",
  "-p MemoryMax=3200M -p TasksMax=240 -p CPUQuota=160% -p RuntimeMaxSec=420",
  "-p WorkingDirectory=" + agent, "-E GAME_HOST_GAMES_DIR=" + games,
  "-E PLAYBOUND_CATALOG_STAGING=1 -E PB_PRIVATE_MANAGED_TEST=1",
  "/usr/bin/node tools/managed-catalog-smoke.mjs", slug, "--remote-client",
], { stdio: ["pipe", "pipe", "inherit"] });
function failed(err) {
  console.error(err.message);
  ssh.kill();
  process.exitCode = 1;
}
let peer;
socket.on("message", (packet, sender) => {
  if (!sender.address.startsWith("127.") || !packet.length || !ssh.stdin.writable) return;
  peer ??= sender;
  if (peer.port === sender.port && peer.address === sender.address) forwardDatagram(ssh.stdin, packet);
});
ssh.stdout.on("data", receiveDatagrams(packet => {
  if (peer) socket.send(packet, peer.port, peer.address);
}, failed));
ssh.stdin.on("error", failed);
socket.on("error", failed);
try {
  const [code] = await once(ssh, "close");
  if (code !== 0) process.exitCode = 1;
} finally {
  socket.close();
}
