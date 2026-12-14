import assert from "node:assert/strict";
import { test } from "node:test";

/** Minimal DOM: enough for the choice sheet to render, focus and answer. */
function fakeDom() {
  const listeners = new Map();
  const body = { children: [], appendChild(el) { this.children.push(el); el.isConnected = true; } };
  const makeButton = (choice, cls) => ({ dataset: { choice }, className: cls, focus() { globalThis.document.activeElement = this; },
    closest(sel) { return sel === "[data-choice]" ? this : null; } });
  globalThis.document = {
    body, activeElement: null,
    createElement() {
      return {
        classList: { add() {}, remove() {} }, setAttribute() {}, remove() { this.removed = true; },
        _html: "", _buttons: [],
        set innerHTML(html) {
          this._html = html;
          this._buttons = [...html.matchAll(/<button type="button" class="([^"]+)" data-choice="([^"]+)"/g)].map((m) => makeButton(m[2], m[1]));
        },
        get innerHTML() { return this._html; },
        querySelectorAll(sel) { return sel === ".pb-choice" ? this._buttons.filter((b) => b.className.startsWith("pb-choice")) : this._buttons; },
        querySelector() { return null; },
        addEventListener(name, cb) { this["on" + name] = cb; },
      };
    },
    addEventListener(name, cb) { listeners.set(name, cb); },
    removeEventListener(name) { listeners.delete(name); },
  };
  globalThis.requestAnimationFrame = (cb) => cb();
  return { body, key: (key) => listeners.get("keydown")?.({ key, preventDefault() {}, stopPropagation() {} }) };
}

test("choice sheet renders branded cards, escapes text and resolves the clicked id", async () => {
  const dom = fakeDom();
  const { showBrandedChoice } = await import("./installPrompt.js");
  const pending = showBrandedChoice({ title: "How do you want to play?", body: "Simon <Destiny>",
    choices: [{ id: "keyboard", title: "Mouse and keyboard" }, { id: "controller", title: "Controller", featured: true }] });
  await new Promise(setImmediate);
  const root = dom.body.children[0];
  assert.match(root.innerHTML, /pb-prompt-sheet pb-choice-sheet/);
  assert.match(root.innerHTML, /pb-prompt-wordmark/);
  assert.match(root.innerHTML, /Simon &lt;Destiny&gt;/);
  assert.equal(document.activeElement.dataset.choice, "keyboard", "first option has focus");
  dom.key("ArrowDown");
  assert.equal(document.activeElement.dataset.choice, "controller");
  root.onclick({ target: root._buttons[1] });
  assert.equal(await pending, "controller");
});

test("Escape cancels the choice sheet", async () => {
  const dom = fakeDom();
  const { showBrandedChoice } = await import("./installPrompt.js");
  const pending = showBrandedChoice({ title: "Pick", choices: [{ id: "a", title: "A" }] });
  await new Promise(setImmediate);
  dom.key("Escape");
  assert.equal(await pending, "cancel");
});
