"use strict";
const crypto = require("node:crypto");
const net = require("node:net");
const { deviceHeaders } = require("../main/remotePlayDevice");
const { validId } = require("./nightjar");

// Only a local, one-use server created for explicit pairing or for a claimed
// Remote Play request. Neither side accepts a command, executable or game ID.
function credentials(dir, storage) {
  if (!storage.isEncryptionAvailable()) throw Error("Windows secure storage unavailable.");
  const secret = deviceHeaders(dir, storage)["x-playbound-stream-key"];
  const pipe =
    "\\\\.\\pipe\\playbound-stream-" + crypto.createHash("sha256").update(secret).digest("hex").slice(0, 32);
  const proof = (nonce, client, app) =>
    crypto
      .createHmac("sha256", secret)
      .update(JSON.stringify([nonce, client, app]))
      .digest("hex");
  return { pipe, proof };
}
function message(socket, read) {
  let buf = "";
  const onData = (chunk) => {
    buf += chunk.toString("utf8");
    if (buf.length > 1024) return socket.destroy();
    if (!buf.includes("\n")) return;
    socket.off("data", onData);
    try {
      read(JSON.parse(buf));
    } catch {
      socket.destroy();
    }
  };
  socket.on("data", onData);
}
function listen(auth, expected, timeout = 60000) {
  let connection,
    closed = false,
    resolve,
    reject;
  const ready = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  const server = net.createServer((socket) => {
    if (connection || closed) return socket.destroy();
    const nonce = crypto.randomBytes(32).toString("hex");
    socket.on("error", () => socket.destroy());
    socket.setTimeout(3500, () => socket.destroy());
    message(socket, ({ client, app, mac }) => {
      if (
        closed ||
        connection ||
        !validId(client) ||
        !validId(app) ||
        (expected && (expected.client !== client || expected.app !== app)) ||
        mac !== auth.proof(nonce, client, app)
      )
        return socket.destroy();
      connection = socket;
      socket.setTimeout(0);
      clearTimeout(timer);
      server.close();
      resolve({ client, app, socket });
    });
    socket.write(JSON.stringify({ nonce }) + "\n");
  });
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    if (server.listening) server.close();
    connection?.end();
    reject(Error("The Rubylight entry did not connect. Check the paired device and command."));
  }
  const timer = setTimeout(close, timeout);
  server.on("error", close);
  server.listen(auth.pipe, () => {
    if (closed) server.close();
  });
  return { ready, close };
}
function runBridge(app, storage) {
  const client = process.env.SUNSHINE_CLIENT_UUID,
    entry = process.env.APOLLO_APP_UUID;
  if (
    process.platform !== "win32" ||
    !validId(client) ||
    !validId(entry) ||
    process.env.SUNSHINE_APP_NAME !== "PlayBound"
  )
    return app.exit(1);
  const auth = credentials(app.getPath("userData"), storage);
  const socket = net.createConnection(auth.pipe);
  socket.on("error", () => app.exit(1));
  socket.on("close", () => app.exit(0));
  socket.setTimeout(7000, () => socket.destroy());
  message(socket, ({ nonce }) => {
    if (!/^[a-f0-9]{64}$/.test(nonce)) return socket.destroy();
    socket.setTimeout(0);
    socket.write(JSON.stringify({ client, app: entry, mac: auth.proof(nonce, client, entry) }) + "\n");
  });
}
module.exports = { credentials, listen, runBridge };
