const pb = () => window.playbound;
export async function streamSetup(action, params = {}, anchor, game) {
  if (document.getElementById("pb-stream-setup")) return false;
  const dialog = document.createElement("dialog");
  dialog.id = "pb-stream-setup";
  dialog.className = "pb-kit-panel";
  dialog.style.cssText =
    "margin:auto;width:min(460px,90vw);color:inherit;background:var(--panel,#151925);padding:24px;border-radius:16px";
  dialog.innerHTML = `<h2></h2><p role="status"></p><button type="button" class="btn-secondary">Cancel</button>`;
  dialog.querySelector("h2").textContent = game ? "Play " + game : "Set up streaming";
  const status = dialog.querySelector("p");
  const button = dialog.querySelector("button");
  status.textContent = "Checking this PC…";
  document.body.append(dialog);
  dialog.showModal();
  let cancelled = false,
    working = false,
    timer;
  function cancel() {
    if (cancelled) return;
    cancelled = true;
    button.disabled = true;
    status.textContent = "Stopping setup. If Windows has started installing, it will finish first.";
    if (working) void pb().nativeStreaming("cancelSetup");
  }
  dialog.oncancel = (e) => {
    e.preventDefault();
    cancel();
  };
  button.onclick = cancel;
  const watching = new MutationObserver(() => {
    if (anchor && !anchor.isConnected) cancel();
  });
  if (anchor) watching.observe(document.body, { childList: true, subtree: true });
  try {
    if (action === "waitForHost") {
      const deadline = Date.now() + 180000;
      status.textContent =
        "On your gaming PC, open PlayBound → Devices, choose this computer and select Set up hosting. We’ll continue here automatically.";
      while (!cancelled) {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        if (cancelled) return false;
        const result = await pb().remotePlayListDevices();
        if (!result.ok) throw Error(result.error || "Could not check your computers.");
        const hosts = (result.devices || []).filter(readyHost);
        if (hosts.length) return hosts;
        if (Date.now() > deadline)
          throw Error("Still waiting for your gaming PC. Check hosting in Devices and try again.");
      }
      return false;
    }
    working = true;
    timer = setInterval(async () => {
      const progress = await pb().nativeStreaming("setupProgress");
      if (!cancelled && progress?.message) status.textContent = progress.message;
    }, 500);
    const result = await pb().nativeStreaming(action, params);
    if (cancelled || result.cancelled) return false;
    if (!result.ok) throw Error(result.error || "Could not finish setup.");
    return true;
  } finally {
    clearInterval(timer);
    watching.disconnect();
    dialog.close();
    dialog.remove();
  }
}
export function readyHost(pc) {
  return (
    pc.streamingAllowed !== false &&
    pc.capabilities?.rubylightHost === true &&
    pc.capabilities?.remotePlayHost === true &&
    Date.now() - Date.parse(pc.lastSeenAt) < 150000
  );
}
