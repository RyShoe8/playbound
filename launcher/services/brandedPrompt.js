/**
 * PlayBound-styled prompts, asked from the main process.
 *
 * Install, setup and launch questions used to open the operating system's
 * message box: a grey Windows dialog or a macOS sheet with PlayBound's name in
 * the title and nothing else of ours. Those questions now render inside the
 * launcher window (renderer/installPrompt.js) with the brand's colours, type
 * and component cards that link to each project's official site.
 *
 * The call shape mirrors dialog.showMessageBox so callers change little:
 * `{ title, message, detail, buttons, defaultId, cancelId, checkboxLabel,
 * checkboxChecked }` plus optional `eyebrow`, `tone`, `icon`, `component`,
 * `points` and `buttonStyles`. It resolves to `{ response, checkboxChecked }`.
 *
 * When there is no window to draw in (a deep link arriving before the UI has
 * loaded, the window closed mid-question) it falls back to the native dialog,
 * so a question is never silently answered on the player's behalf.
 */

"use strict";

const crypto = require("crypto");

const REPLY_CHANNEL = "branded-prompt-reply";
const ASK_CHANNEL = "branded-prompt";
const TIMEOUT_MS = 10 * 60 * 1000;

function str(value, max = 2000) {
  return value == null ? "" : String(value).slice(0, max);
}

/** Keep only plain data the renderer knows how to draw. */
function normalizeSpec(options = {}) {
  const buttons = (Array.isArray(options.buttons) && options.buttons.length ? options.buttons : ["OK"])
    .slice(0, 4)
    .map((b) => str(b, 80));
  const clampIndex = (n, fallback) =>
    Number.isInteger(n) && n >= 0 && n < buttons.length ? n : fallback;
  const cancelId = clampIndex(options.cancelId, buttons.length > 1 ? buttons.length - 1 : 0);
  const defaultId = clampIndex(options.defaultId, 0);
  const styles = Array.isArray(options.buttonStyles) ? options.buttonStyles : [];
  const component = options.component && typeof options.component === "object"
    ? {
        id: str(options.component.id, 40),
        icon: str(options.component.icon, 40),
        name: str(options.component.name, 120),
        role: str(options.component.role, 120),
        maker: str(options.component.maker, 120),
        license: str(options.component.license, 120),
        url: /^https:\/\//i.test(String(options.component.url || "")) ? str(options.component.url, 300) : "",
        urlLabel: str(options.component.urlLabel, 120),
      }
    : null;
  return {
    eyebrow: str(options.eyebrow || "PlayBound", 80),
    tone: ["info", "question", "warning", "danger"].includes(options.tone)
      ? options.tone
      : options.type === "warning" ? "warning" : options.type === "question" ? "question" : "info",
    icon: str(options.icon, 40),
    title: str(options.message || options.title, 300),
    body: str(options.detail, 4000),
    points: Array.isArray(options.points) ? options.points.slice(0, 6).map((p) => str(p, 400)) : [],
    component,
    buttons: buttons.map((label, i) => ({
      label,
      style: ["primary", "secondary", "danger", "ghost"].includes(styles[i])
        ? styles[i]
        : i === cancelId ? "ghost" : i === defaultId ? "primary" : "secondary",
    })),
    defaultId,
    cancelId,
    checkbox: options.checkboxLabel
      ? { label: str(options.checkboxLabel, 200), checked: Boolean(options.checkboxChecked) }
      : null,
  };
}

/** Native fallback text: keep the official link visible even without our UI. */
function nativeOptions(options, spec) {
  const extra = [];
  if (spec.points.length) extra.push(spec.points.map((p) => `• ${p}`).join("\n"));
  if (spec.component?.url) extra.push(`Learn more: ${spec.component.url}`);
  return {
    type: spec.tone === "danger" ? "warning" : spec.tone,
    title: options.title || "PlayBound",
    message: spec.title,
    detail: [spec.body, ...extra].filter(Boolean).join("\n\n"),
    buttons: spec.buttons.map((b) => b.label),
    defaultId: spec.defaultId,
    cancelId: spec.cancelId,
    noLink: true,
    ...(spec.checkbox ? { checkboxLabel: spec.checkbox.label, checkboxChecked: spec.checkbox.checked } : {}),
  };
}

/**
 * @param {{ ipcMain: any, dialog: any, getWindow: () => any }} deps
 */
function createBrandedPrompt({ ipcMain, dialog, getWindow }) {
  const pending = new Map();

  ipcMain.handle(REPLY_CHANNEL, (event, requestId, reply) => {
    const entry = pending.get(requestId);
    if (!entry || event.sender !== entry.sender) return false;
    const response = Number(reply?.response);
    entry.finish({
      response: Number.isInteger(response) && response >= 0 && response < entry.spec.buttons.length
        ? response
        : entry.spec.cancelId,
      checkboxChecked: entry.spec.checkbox ? Boolean(reply?.checkboxChecked) : false,
    });
    return true;
  });

  async function nativeFallback(options, spec, target) {
    const opts = nativeOptions(options, spec);
    const res = target ? await dialog.showMessageBox(target, opts) : await dialog.showMessageBox(opts);
    return { response: res.response, checkboxChecked: Boolean(res.checkboxChecked) };
  }

  /**
   * Ask a question in the launcher window.
   * @returns {Promise<{ response: number, checkboxChecked: boolean }>}
   */
  function ask(options = {}) {
    const spec = normalizeSpec(options);
    const target = getWindow();
    const usable = target && !target.isDestroyed() && !target.webContents.isDestroyed()
      && !target.webContents.isLoading();
    if (!usable) {
      return nativeFallback(options, spec, target && !target.isDestroyed() ? target : null);
    }
    return new Promise((resolve) => {
      const requestId = crypto.randomUUID();
      let done = false;
      const cancel = () => finish({ response: spec.cancelId, checkboxChecked: false });
      const onGone = () => cancel();
      function finish(result) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        pending.delete(requestId);
        target.removeListener("closed", onGone);
        if (!target.webContents.isDestroyed()) {
          target.webContents.removeListener("did-navigate", onGone);
          target.webContents.removeListener("render-process-gone", onGone);
        }
        resolve(result);
      }
      const timer = setTimeout(cancel, TIMEOUT_MS);
      pending.set(requestId, { sender: target.webContents, spec, finish });
      target.once("closed", onGone);
      target.webContents.once("did-navigate", onGone);
      target.webContents.once("render-process-gone", onGone);
      try {
        if (target.isMinimized()) target.restore();
        target.show();
        target.focus();
        target.webContents.send(ASK_CHANNEL, { requestId, ...spec });
      } catch {
        cancel();
      }
    });
  }

  return { ask, pendingCount: () => pending.size };
}

module.exports = { createBrandedPrompt, normalizeSpec, nativeOptions, REPLY_CHANNEL, ASK_CHANNEL };
