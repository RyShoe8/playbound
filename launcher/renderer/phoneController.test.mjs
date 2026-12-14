import { test } from "node:test";
import assert from "node:assert/strict";

for (const status of ["testing", "ready", "published"]) {
  for (const method of ["controller", "flightstick", "wheel", "touch"]) {
    test(`${status} catalog ${method} support offers the input choice without a registry entry`, async () => {
      const oldWindow = globalThis.window, oldDocument = globalThis.document;
      let choose, fetched = 0, bridgeStarts = 0;
      const calls = [];
      // The input chooser is the shared branded choice sheet: one click handler on its root.
      const root = { classList: { add() {}, remove() {} }, setAttribute() {}, innerHTML: "", remove() {},
        addEventListener: (_event, cb) => { choose = () => cb({ target: { closest: () => ({ dataset: { choice: method } }) } }); },
        querySelectorAll: () => [] };
      try {
        globalThis.document = { getElementById: () => null, createElement: () => root, body: { appendChild() {} },
          addEventListener() {}, removeEventListener() {} };
        globalThis.window = { playbound: {
          getGameDetail: async slug => { fetched++; assert.equal(slug, "fixture"); return { status, controls: { schemes: [{ scheme: method, supported: true }] } }; },
          couchState: async () => ({ active: false }), getPlayBoundControlsAvailability: async () => ({ available: false }),
          getControllerSupport: async () => ({ kind: "unsupported" }), stopGamepadBridge: async () => {},
          startGamepadBridge: async () => { bridgeStarts++; },
        } };
        const { maybeOfferPhoneControllerThenPlay } = await import("./phoneController.js");
        const launch = maybeOfferPhoneControllerThenPlay({ gameSlug: "fixture", title: "Fixture" }, async opts => calls.push(opts), "fixture");
        for (let i = 0; i < 20 && !choose; i++) await new Promise(resolve => setImmediate(resolve));
        assert.equal(typeof choose, "function");
        assert.match(root.innerHTML, new RegExp(`data-choice="${method}"`));
        if (method !== "controller") assert.doesNotMatch(root.innerHTML, /data-choice="(?:controller|phone|mixed)"/);
        choose();
        assert.equal(await launch, true);
        assert.deepEqual(calls, [{ inputMode: method }]);
        assert.equal(fetched, 1);
        assert.equal(bridgeStarts, 0);
      } finally { globalThis.window = oldWindow; globalThis.document = oldDocument; }
    });
  }
}

test("explicit unsupported schemes beat stale registry claims; unknown games remain keyboard-only", async () => {
  const oldWindow = globalThis.window;
  try {
    globalThis.window = { playbound: { getControllerSupport: async () => ({ kind: "native" }) } };
    const { gameSupportsController, maybeOfferPhoneControllerThenPlay } = await import("./phoneController.js");
    assert.equal(await gameSupportsController({ controls: { schemes: [{ scheme: "controller", supported: false }] } }, "fixture"), false);
    assert.equal(await gameSupportsController({ hasControllerSupport: true }, "fixture"), true);
    assert.equal(await gameSupportsController({ editionHasControllerSupport: false,
      controls: { schemes: [{ scheme: "controller", supported: true }] } }, "fixture"), false);
    globalThis.window.playbound.getControllerSupport = async () => ({ kind: "unknown" });
    globalThis.window.playbound.getGameDetail = async () => { throw new Error("offline"); };
    const calls = [];
    await maybeOfferPhoneControllerThenPlay({ gameSlug: "fixture" }, async opts => calls.push(opts), "fixture");
    assert.deepEqual(calls, [{ inputMode: "keyboard" }]);
  } finally { globalThis.window = oldWindow; }
});

test("a non-native OutRun profile offers PlayBound Controls instead of forcing keyboard", async () => {
  const oldWindow = globalThis.window;
  const oldDocument = globalThis.document;
  let chooseController;
  let bridgeStarts = 0;
  const playCalls = [];
  const root = {
    classList: { add() {}, remove() {} },
    setAttribute() {},
    remove() {},
    addEventListener: (_event, callback) => {
      chooseController = () => callback({ target: { closest: () => ({ dataset: { choice: "controller" } }) } });
    },
    querySelectorAll: () => [],
    innerHTML: "",
  };
  try {
    globalThis.document = {
      getElementById: () => null,
      createElement: () => root,
      body: { appendChild() {} },
      addEventListener() {},
      removeEventListener() {},
    };
    globalThis.window = {
      playbound: {
        couchState: async () => ({ active: false }),
        getPlayBoundControlsAvailability: async () => ({ available: true, preview: true }),
        getControllerSupport: async () => ({ kind: "unsupported" }),
        stopGamepadBridge: async () => {},
        startGamepadBridge: async () => { bridgeStarts++; return { ok: true }; },
      },
    };
    const { maybeOfferPhoneControllerThenPlay } = await import(`./phoneController.js?profile-choice=${Date.now()}`);
    const launch = maybeOfferPhoneControllerThenPlay(
      { title: "OutRun", gameSlug: "outrun" },
      async (opts) => playCalls.push(opts),
      "outrun",
    );
    for (let i = 0; i < 10 && !chooseController; i++) await new Promise((resolve) => setImmediate(resolve));
    assert.equal(typeof chooseController, "function", "controller choice should be offered");
    assert.match(root.innerHTML, /PlayBound Controls/);
    assert.doesNotMatch(root.innerHTML, /data-choice="phone"/);
    chooseController();
    assert.equal(await launch, true);
    assert.deepEqual(playCalls, [{ inputMode: "controller", controlsPreview: true }]);
    assert.equal(bridgeStarts, 0, "keyboard synthesis must not start the virtual controller bridge");
  } finally {
    globalThis.window = oldWindow;
    globalThis.document = oldDocument;
  }
});


test("imported identity and selected edition reach controller support unchanged", async () => {
  const oldWindow = globalThis.window;
  const calls = [];
  try {
    globalThis.window = { playbound: { getControllerSupport: async (...args) => { calls.push(args); return { kind: "native" }; } } };
    const { gameSupportsController } = await import("./phoneController.js");
    assert.equal(await gameSupportsController({ gameSlug: "custom-steam-123", editionSlug: "original" }, "custom-steam-123"), true);
    assert.deepEqual(calls, [["custom-steam-123", "original"]]);
  } finally { globalThis.window = oldWindow; }
});
