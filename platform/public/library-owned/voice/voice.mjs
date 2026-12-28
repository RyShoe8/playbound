import { mountVoice } from "./media-v1.mjs";

const el = (id) => document.getElementById(id);
const desktop = window.partyCall;
const embedded = !desktop && window.parent !== window;
const lifetime = new AbortController();
let actions;
let party,
  connected = false,
  compact = false;

function notify(action) {
  if (desktop) desktop.notify(action);
  else if (embedded) parent.postMessage({ type: "pb-voice", action }, location.origin);
}
function size(small) {
  compact = small;
  if (small) actions?.stopWatching();
  document.documentElement.classList.toggle("small", small);
  el("size").textContent = small ? "Expand" : "Collapse";
  notify(small ? "collapse" : "expand");
}
function close() {
  lifetime.abort();
  notify("close");
}
async function request(action, body = {}) {
  if (desktop) {
    const result = await desktop.request(action, body);
    if (result.error) throw Error(result.error);
    return result;
  }
  const response = await fetch("/api/parties/" + party + "/media/" + action, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    keepalive: action === "leave",
    redirect: "error",
    signal: AbortSignal.timeout(16000),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "Voice is unavailable.");
  return result;
}
async function start(id) {
  if (party || !/^[a-f0-9]{24}$/.test(id)) return;
  party = id;
  try {
    await mountVoice(
      {
        join: () => request("connect"),
        share: (session, enabled) => request("share", { session, enabled }),
        leave: (session) => request("leave", { session }),
      },
      {
        signal: lifetime.signal,
        shortcuts: embedded ? parent : undefined,
        onReady(controller) {
          actions = controller;
        },
        closed(reason) {
          actions = undefined;
          if (connected) {
            if (reason === "Call ended" && leaving) return close();
            connected = false;
            size(false);
            el("exit").hidden = false;
            el("size").hidden = true;
            el("welcome").querySelector("p").textContent =
              "Check your party and connection before rejoining.";
            el("retry").hidden = false;
          }
        },
      },
    );
    if (lifetime.signal.aborted) return;
    if (!actions) throw Error("The call ended while connecting. Try joining again.");
    connected = true;
    el("exit").hidden = true;
    el("size").hidden = false;
    el("mic").focus();
  } catch (error) {
    if (lifetime.signal.aborted) return;
    el("status").textContent = "Disconnected";
    el("welcome").querySelector("h1").textContent = "Couldn’t join voice";
    el("welcome").querySelector("p").textContent = "Your party and text chat are still available.";
    el("error").textContent = error.message || "Check your connection and try again.";
    el("retry").hidden = false;
  }
}
let leaving = false;
el("leave").addEventListener(
  "click",
  () => {
    leaving = true;
  },
  true,
);
el("size").onclick = () => size(!compact);
el("exit").onclick = close;
el("retry").onclick = () => notify("retry");
window.addEventListener("pagehide", () => lifetime.abort());
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && connected && !event.defaultPrevented && !document.fullscreenElement)
    size(true);
});
if (desktop) {
  desktop.onExpand(() => size(false));
  void start(desktop.party);
} else if (embedded) {
  window.addEventListener("message", (event) => {
    if (event.source !== parent || event.origin !== location.origin || event.data?.type !== "pb-voice")
      return;
    if (event.data.action === "start") void start(event.data.party);
    if (event.data.action === "expand") size(false);
    if (event.data.action === "stop") close();
  });
} else {
  el("welcome").textContent = "Open voice from your PlayBound party.";
}
