/**
 * Shows the game being played on the player's Discord profile.
 *
 * Talks to the Discord desktop app on this computer over its local socket, so
 * nothing is sent while Discord is closed and no account has to be linked.
 * Closing the socket, or the launcher, clears the profile again.
 */
const net = require("net");
const path = require("path");

const HANDSHAKE = 0;
const FRAME = 1;
const CLOSE = 2;
const PING = 3;
const PONG = 4;
const SOCKETS = 10;
/** Nothing Discord sends us is near this. More means it is not Discord. */
const MAX_FRAME = 64 * 1024;

function encode(op, payload) {
  const body = Buffer.from(JSON.stringify(payload));
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

/** Whole frames in `buffer`, and the bytes left over for the next read. */
function decode(buffer) {
  const frames = [];
  let at = 0;
  while (buffer.length - at >= 8) {
    const length = buffer.readInt32LE(at + 4);
    if (length < 0 || length > MAX_FRAME) throw new Error("Unexpected data from Discord");
    if (buffer.length - at - 8 < length) break;
    frames.push({ op: buffer.readInt32LE(at), data: JSON.parse(buffer.toString("utf8", at + 8, at + 8 + length)) });
    at += 8 + length;
  }
  return { frames, rest: buffer.subarray(at) };
}

function socketPaths(platform = process.platform, env = process.env) {
  const numbers = Array.from({ length: SOCKETS }, (_, n) => `discord-ipc-${n}`);
  if (platform === "win32") return numbers.map((name) => `\\\\?\\pipe\\${name}`);
  const base = env.XDG_RUNTIME_DIR || env.TMPDIR || env.TMP || env.TEMP || "/tmp";
  // Flatpak and Snap copies of Discord keep the socket in their own folder.
  const folders = platform === "linux" ? [base, path.join(base, "app/com.discordapp.Discord"), path.join(base, "snap.discord")] : [base];
  return folders.flatMap((folder) => numbers.map((name) => path.join(folder, name)));
}

/** What Discord shows. Only published catalog games: nothing imported, hidden or in testing. */
function activityFor(entry, { siteUrl, startedAt, party }) {
  if (!entry?.slug || !entry.title || entry.testing || entry.status !== "published") return null;
  const image = /^https:\/\//.test(entry.coverImage || "") ? entry.coverImage : null;
  return {
    details: String(entry.title).slice(0, 128),
    // Show the game's name, not the app's, next to the player's name.
    status_display_type: 2,
    timestamps: { start: startedAt },
    ...(image ? { assets: { large_image: image, large_text: String(entry.title).slice(0, 128) } } : {}),
    ...(party ? { state: "In a party", party: { id: String(party.id), size: [party.size, Math.max(party.size, party.max)] } } : {}),
    buttons: [{ label: "View on PlayBound", url: `${siteUrl}/games/${encodeURIComponent(entry.slug)}` }],
  };
}

function createDiscordProfile({ connect = net.connect, paths = socketPaths(), pid = process.pid, timeoutMs = 5000 } = {}) {
  let socket = null;
  let shown = "null";
  let nonce = 0;
  let queue = Promise.resolve();

  function drop() {
    socket?.destroy();
    socket = null;
    shown = "null";
  }

  /** Resolves once Discord has accepted us, or rejects if this is not a live Discord. */
  function open(socketPath, clientId) {
    return new Promise((resolve, reject) => {
      const candidate = connect(socketPath);
      let buffer = Buffer.alloc(0);
      const fail = (err) => {
        clearTimeout(timer);
        candidate.destroy();
        if (socket === candidate) drop();
        reject(err);
      };
      const timer = setTimeout(() => fail(new Error("Discord did not answer")), timeoutMs);
      candidate.on("connect", () => candidate.write(encode(HANDSHAKE, { v: 1, client_id: clientId })));
      candidate.on("error", fail);
      candidate.on("close", () => fail(new Error("Discord closed the connection")));
      candidate.on("data", (chunk) => {
        try {
          const read = decode(Buffer.concat([buffer, chunk]));
          buffer = read.rest;
          for (const { op, data } of read.frames) {
            if (op === PING) candidate.write(encode(PONG, data));
            else if (op === CLOSE) return fail(new Error(data?.message || "Discord closed the connection"));
            else if (op === FRAME && data.evt === "READY") {
              clearTimeout(timer);
              candidate.unref?.();
              resolve(candidate);
            }
          }
        } catch (err) {
          fail(err);
        }
      });
    });
  }

  async function ensure(clientId) {
    if (socket) return true;
    for (const socketPath of paths) {
      try {
        socket = await open(socketPath, clientId);
        return true;
      } catch {
        /* Not this one. Usually Discord is simply not running. */
      }
    }
    return false;
  }

  async function apply(activity, clientId) {
    const next = JSON.stringify(activity);
    if (next === shown) return Boolean(activity);
    if (!activity) {
      drop();
      return false;
    }
    if (!clientId || !(await ensure(clientId))) return false;
    socket.write(encode(FRAME, { cmd: "SET_ACTIVITY", args: { pid, activity }, nonce: String(++nonce) }));
    shown = next;
    return true;
  }

  return {
    /** Shows `activity`, or clears the profile with null. Never throws. */
    show(activity, clientId) {
      queue = queue.then(() => apply(activity, clientId)).catch(() => {
        drop();
        return false;
      });
      return queue;
    },
    clear: drop,
  };
}

module.exports = { activityFor, createDiscordProfile, decode, encode, socketPaths };
