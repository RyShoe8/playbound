"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");
const { test } = require("node:test");

const source = readFileSync(join(__dirname, "overlay.js"), "utf8");

test("RimWorld party controls show players and console without granting hosted lifecycle actions", async () => {
  const overlay = await renderOverlay(
    {party:{id:"0123456789abcdef01234567",gameTitle:"RimWorld Together"}},
    {supported:true,canEdit:true,phase:"live",gameSlug:"rimworld",controlKind:"vps-agent",definitions:[],values:{},capabilities:{players:true,console:true},status:{status:"running"}},
    {getHostedServerPlayers:async()=>({players:[{id:"SmFja3k=",name:"Jacky"}]})}
  );
  assert.match(overlay.root.innerHTML, /Jacky/);
  assert.match(overlay.root.innerHTML, /console/i);
  assert.doesNotMatch(overlay.root.innerHTML, /data-hosted-action="(?:start|stop|restart)"/);
});

test("A public RimWorld server never gains party console controls", async () => {
  let reads = 0;
  const overlay = await renderOverlay(
    {party:{id:"0123456789abcdef01234567",gameTitle:"RimWorld Together"}},
    {supported:false,canEdit:false,gameSlug:"rimworld",reason:"Managed centrally"},
    {getHostedServerPlayers:async()=>{reads++;return {players:[]};}}
  );
  assert.match(overlay.root.innerHTML, /Managed centrally/);
  assert.equal(reads,0);
  assert.doesNotMatch(overlay.root.innerHTML, /id="hosted-console/);
});

async function renderOverlay(context, serverSettings, extraPlaybound = {}) {
  const root = { innerHTML: "", querySelectorAll: () => [], querySelector: () => null };
  const subject = { textContent: "" };
  const buttons = new Map();
  const tabs = {
    innerHTML: "",
    querySelectorAll: () => ["game", "library"].map((tab) => {
      const button = { dataset: { tab }, addEventListener: (_event, handler) => buttons.set(tab, handler) };
      return button;
    }),
  };
  const elements = { root, subject, tabs, close: { addEventListener() {} } };
  const document = {
    getElementById: (id) => elements[id] || null,
    addEventListener() {},
  };
  const playbound = {
    getOverlayContext: async () => context,
    getServerSettings: async () => serverSettings,
    ...extraPlaybound,
  };
  const {navIconSvg}=await import("./navIcons.js");
  const {uiIcon}=await import("./uiIcons.js");
  runInNewContext(source.replace('import { mountControlCenter } from "./experience.js";', '').replace('import { navIconSvg } from "./navIcons.js";', '').replace('import { uiIcon } from "./uiIcons.js";', ''), { navIconSvg, uiIcon, document, window: { playbound }, console, setInterval: () => 0, setTimeout });
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
  return { root, tabs, subject, clickTab: (tab) => buttons.get(tab)?.() };
}

test("The Game tab opens directly for a solo game and keeps its tuning panel visible", async () => {
  const overlay = await renderOverlay({
    party: null,
    controls: {
      gameTitle: "Example Game",
      profileName: "PlayBound Recommended",
      settings: { sensitivity: 1.35, invertY: false },
      bindings: [{ input: "LEFT_UP", action: "Move forward" }],
    },
  });
  assert.doesNotMatch(overlay.tabs.innerHTML, /data-tab="controls"|aria-haspopup="dialog"/);
  assert.match(overlay.tabs.innerHTML, /data-tab="center".*Control Center/);
  assert.deepEqual([...overlay.tabs.innerHTML.matchAll(/data-nav-icon="(\w+)"/g)].map(m=>m[1]),["friends","games","library","settings"]);
  assert.match(overlay.tabs.innerHTML, /tab active[^>]*data-tab="game"/);
  assert.match(overlay.root.innerHTML, /Look sensitivity/);
  assert.match(overlay.root.innerHTML, /View controls/);
  assert.doesNotMatch(overlay.tabs.innerHTML, /data-tab="server"/);
});

test("Server controls remain available with a party", async () => {
  const overlay = await renderOverlay(
    { party: { id: "p1", gameTitle: "Example Game" }, controls: null },
    { supported: false, reason: "Server settings are unavailable" }
  );
  assert.match(overlay.tabs.innerHTML, /tab active[^>]*data-tab="friends"/);
  assert.match(overlay.root.innerHTML, /Server settings are unavailable/);
});

test("Hosted server overlay shows the same map actions and restart warning as web management", async () => {
  const overlay = await renderOverlay(
    { party: { id: "hosted:server1", gameTitle: "Counter-Strike: Source" } },
    { supported: true, maps: true, canEdit: true, phase: "live", gameSlug: "counter-strike-source", definitions: [], values: {}, status: { status: "running", host: "1.2.3.4", port: 27060 } },
    { getServerMaps: async () => ({ options: [{ value: "de_dust2", label: "Dust2" }, { value: "cs_office", label: "Office" }], current: "de_dust2", running: true, mode: "live", canNext: true, canRotate: false, rotation: [] }) }
  );
  assert.match(overlay.root.innerHTML, /Current map/);
  assert.match(overlay.root.innerHTML, /Office/);
  assert.match(overlay.root.innerHTML, /Play next/);
});

test("Hosted server overlay exposes permitted lifecycle, players, and game console even without game settings", async () => {
  const overlay = await renderOverlay(
    { party: { id: "hosted:0123456789abcdef01234567", gameTitle: "Example server" } },
    { supported: false, canEdit: false, phase: "live", definitions: [], values: {},
      status: { status: "running", host: "1.2.3.4", port: 27015 },
      permissions: ["server:view", "server:restart", "server:stop", "server:console"],
      capabilities: { players: true, console: true } },
    { getHostedServerPlayers: async () => ({ players: [{ name: "Player One", pingMs: 42 }] }) }
  );
  assert.match(overlay.root.innerHTML, /Restart/);
  assert.match(overlay.root.innerHTML, /Stop/);
  assert.match(overlay.root.innerHTML, /Player One/);
  assert.match(overlay.root.innerHTML, /Game console/);
  assert.doesNotMatch(overlay.root.innerHTML, /data-hosted-action="start"/);
});

test("hosted logs are owner/admin permission gated and never polled on opening", async () => {
  for (const allowed of [false, true]) {
    let reads = 0;
    const overlay = await renderOverlay(
      { party: { id: "hosted:0123456789abcdef01234567", gameTitle: "Server" } },
      { supported: false, definitions: [], values: {}, status: { status: "stopped" }, permissions: allowed ? ["server:read_logs"] : [], capabilities: {} },
      { workspaceRequest: async () => { reads++; return { available: true, lines: ["Ready"] }; } }
    );
    assert.equal(overlay.root.innerHTML.includes('id="hosted-refresh-logs"'), allowed);
    assert.equal(reads, 0);
  }
});

test("Hosted moderators get player actions without lifecycle or console permissions", async () => {
  const overlay = await renderOverlay(
    {party:{id:"hosted:0123456789abcdef01234567",gameTitle:"Example"}},
    {supported:false,canEdit:false,phase:"live",definitions:[],values:{},status:{status:"running"},permissions:["server:view","server:kick_players"],capabilities:{players:true,console:true}},
    {getHostedServerPlayers:async()=>({players:[{id:"7",name:"<Jacky>"}]}),workspaceRequest:async()=>({ok:true})}
  );
  assert.match(overlay.root.innerHTML,/data-player-action="kick"/);
  assert.match(overlay.root.innerHTML,/Refresh players/);
  assert.match(overlay.root.innerHTML,/&lt;Jacky&gt;/);
  assert.doesNotMatch(overlay.root.innerHTML,/data-player-action="ban"|data-hosted-action|hosted-console-command/);
});

test("Pending and unreachable hosted servers cannot be started again", async () => {
  for (const status of ["pending","unknown"]) {
    const overlay = await renderOverlay(
      {party:{id:"hosted:0123456789abcdef01234567",gameTitle:"Example"}},
      {supported:false,canEdit:false,phase:"pre-launch",definitions:[],values:{},status:{status},permissions:["server:start"],capabilities:{players:false}}
    );
    assert.match(overlay.root.innerHTML,/data-hosted-action="start" disabled/);
  }
});

test("Re-Volt leader sees the VPS host lobby in the existing Server tab", async () => {
  let reads = 0;
  const overlay = await renderOverlay(
    { party: { id: "0123456789abcdef01234567", gameSlug: "re-volt-rvgl", rvglLobby: true }, controls: null },
    { supported: false, reason: "No declarative server settings" },
    { getRvglLobby: async () => { reads += 1; return { image: "aGVsbG8=" }; } }
  );
  assert.match(overlay.root.innerHTML, /Control the PlayBound VPS lobby/);
  assert.match(overlay.root.innerHTML, /data-rvgl-key="Return"/);
  assert.ok(reads >= 1);
});

test("Re-Volt paid host sees the same lobby controls in the Server tab", async () => {
  let reads = 0;
  const overlay = await renderOverlay(
    { party: { id: "hosted:0123456789abcdef01234567", gameSlug: "re-volt-rvgl", rvglLobby: true }, controls: null },
    { supported: false, reason: "No declarative server settings" },
    { getRvglLobby: async () => { reads += 1; return { image: "aGVsbG8=" }; } }
  );
  assert.match(overlay.root.innerHTML, /Control the PlayBound VPS lobby/);
  assert.ok(reads >= 1);
});

test("Game tab shows active control mapping for selected method when specialized controls is inactive", async () => {
  const overlay = await renderOverlay({
    party: null,
    controls: null,
    guide: {
      inputMode: "controller",
      slug: "the-legend-of-zelda-book-of-mudora",
      title: "The Legend of Zelda: Book of Mudora",
      schemeLabels: { controller: "Controller", keyboard: "Keyboard & Mouse" },
      groupOrder: ["Movement", "Combat"],
      controls: {
        schemes: [
          {
            scheme: "controller",
            bindings: [
              { group: "Movement", action: "Move", input: "D-pad / Left Stick" },
              { group: "Combat", action: "Sword attack", input: "B / Circle" },
            ],
          },
          {
            scheme: "keyboard",
            bindings: [
              { group: "Movement", action: "Move", input: "Arrow keys" },
              { group: "Combat", action: "Sword attack", input: "C" },
            ],
          },
        ],
      },
    },
  });
  assert.match(overlay.tabs.innerHTML, /tab active[^>]*data-tab="game"/);
  assert.match(overlay.root.innerHTML, /<kbd>D-pad<\/kbd> or <kbd>Left Stick<\/kbd>/);
  assert.match(overlay.root.innerHTML, /Sword attack/);
  assert.match(overlay.root.innerHTML, /data-scheme="controller"/);
  assert.match(overlay.root.innerHTML, /data-scheme="keyboard"/);
});

test("Game tab is the default after a launch and shows the game's guide", async () => {
  const overlay = await renderOverlay({
    party: null,
    controls: null,
    guide: {
      slug: "morrowind",
      title: "Morrowind",
      howToQuit: "Press Escape, then choose Exit.",
      address: "147.93.133.235:25565",
      firstPlaySteps: ["Finish character creation first."],
      groupOrder: ["Movement"],
      controls: { schemes: [{ scheme: "keyboard", bindings: [{ group: "Movement", action: "Jump", input: "E" }] }] },
    },
  });
  assert.match(overlay.tabs.innerHTML, /tab active[^>]*data-tab="game"/);
  assert.match(overlay.root.innerHTML, /Press Escape, then choose Exit\./);
  assert.match(overlay.root.innerHTML, /147\.93\.133\.235:25565/);
  assert.match(overlay.root.innerHTML, /Finish character creation first\./);
  assert.equal(overlay.subject.textContent, "Morrowind");
  assert.match(overlay.root.innerHTML, /Jump/);
  assert.match(overlay.root.innerHTML, /<kbd>E<\/kbd>/);
});

test("Game tab explains itself when no game was launched", async () => {
  const overlay = await renderOverlay({ party: null, controls: null, guide: null });
  assert.match(overlay.tabs.innerHTML, /tab active[^>]*data-tab="game"/);
  assert.match(overlay.root.innerHTML, /Launch a game from PlayBound/);
});

test("Game tab preserves and escapes notes when the game's actual bindings are unknown", async () => {
  const overlay = await renderOverlay({
    party: null,
    controls: null,
    guide: { slug: "resident-evil", title: "Resident Evil: SHATTERED", controls: {
      schemes: [], notes: "Use SHATTERED's <input> settings for each player.",
    } },
  });
  assert.match(overlay.root.innerHTML, /SHATTERED's &lt;input&gt; settings/);
  assert.doesNotMatch(overlay.root.innerHTML, /<input> settings/);
  assert.doesNotMatch(overlay.root.innerHTML, /Default controls|WASD/);
});

test("Morrowind admin sees players with Make Ally, ally and invite states, and Run Startup", async () => {
  const overlay = await renderOverlay(
    { party: { id: "p1", gameSlug: "morrowind", gameTitle: "Morrowind" }, controls: null, guide: null },
    {
      supported: true,
      phase: "live",
      gameSlug: "morrowind",
      canEdit: true,
      definitions: [],
      values: {},
      status: { status: "running", host: "147.93.133.235", port: 25565 },
    },
    {
      getTes3mpClaimAdmin: async () => ({
        adminAccount: "Jacky Daytona",
        startupRun: false,
        accounts: [
          { accountName: "Jacky Daytona", online: true, pid: 0, isAdmin: true },
          { accountName: "Hormus", online: true, pid: 1, ally: true },
          { accountName: "Guest", online: true, pid: 2, invitePending: true },
          { accountName: "Stranger", online: true, pid: 3 },
          { accountName: "Offline Pal", online: false, pid: null },
        ],
      }),
    }
  );
  const html = overlay.root.innerHTML;
  assert.match(html, /TES3MP admin: <strong>Jacky Daytona/);
  assert.match(html, /Hormus[\s\S]*Ally <svg class="ui-icon" data-icon="check"/);
  assert.match(html, /Guest[\s\S]*Invite sent/);
  assert.match(html, /data-make-ally="3"/);
  assert.doesNotMatch(html, /data-make-ally="0"/);
  assert.doesNotMatch(html, /Offline Pal/);
  assert.match(html, /id="tes3mp-runstartup"/);
});

test("Game tab looks up any game's controls and only offers Play for games in the library", async () => {
  const catalog = [{ slug: "openra", title: "OpenRA" }, { slug: "boll-deluxe", title: "Boll Deluxe" }];
  const library = [{ slug: "openra", title: "OpenRA" }];
  const overlay = await renderOverlay({ party: null, controls: null, guide: null }, undefined, {
    getCatalog: async () => catalog,
    getInstalled: async () => library,
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(overlay.root.innerHTML, /id="game-pick"/);
  assert.match(overlay.root.innerHTML, /<option value="Boll Deluxe">/);
  assert.doesNotMatch(overlay.root.innerHTML, /data-play|library-search/);
  overlay.clickTab("library");
  assert.match(overlay.root.innerHTML, /data-play="openra"/);
  assert.doesNotMatch(overlay.root.innerHTML, /data-play="boll-deluxe"/);
});

test("companion library keeps the ninth install and deduplicates synced games", async () => {
  const installed = Array.from({ length: 9 }, (_, i) => ({ slug: "local-" + i, title: "Local " + i }));
  const overlay = await renderOverlay({ party: null, controls: null, guide: null }, undefined, {
    getCatalog: async () => [...installed, { slug: "cloud", title: "Cloud game" }],
    getInstalled: async () => installed,
    getCloudLibrary: async () => ({ entries: [{ gameSlug: "local-8" }, { gameSlug: "cloud" }] }),
  });
  await new Promise(resolve => setImmediate(resolve));
  overlay.clickTab("library");
  const html = overlay.root.innerHTML;
  assert.equal(html.match(/data-play="local-8"/g)?.length, 1);
  assert.match(html, /data-game-details="cloud"/);
  assert.doesNotMatch(html, /data-play="cloud"/);
});


test("active mapper controls include shortcut layers and escaped notes ahead of catalog bindings", async () => {
  const overlay = await renderOverlay({ party: null,
    controls: { profileName: "Documented layout", gameTitle: "Game", settings: { sensitivity: 1, invertY: false },
      notes: "Hold <LB> for squad commands", bindings: [{ input: "Y", action: "Swap weapon", output: "X" }],
      contexts: [{ name: "Squad <layer>", trigger: "LB", bindings: [{ input: "A", action: "Power", output: "1" }] }] },
    guide: { title: "Game", controls: { schemes: [{ scheme: "keyboard", bindings: [{ action: "Stale guide", input: "Z" }] }] } }
  });
  assert.ok(overlay.root.innerHTML.includes("Swap weapon (X)"));
  assert.match(overlay.root.innerHTML, /Squad &lt;layer&gt;/);
  assert.match(overlay.root.innerHTML, /Hold &lt;LB&gt;/);
  assert.match(overlay.root.innerHTML, /Power/);
  assert.doesNotMatch(overlay.root.innerHTML, /Stale guide/);
});

test("Ctrl+P shows the launch input before party sync, and discards a previous lookup", async () => {
  const guide = { slug: "example", title: "Example", inputMode: "keyboard", controls: { schemes: [
    { scheme: "controller", bindings: [{ action: "Pad action", input: "A" }] },
    { scheme: "keyboard", bindings: [{ action: "Keyboard action", input: "K" }] },
  ] } };
  let reopen;
  const overlay = await renderOverlay({}, null, {
    onOverlayOpened: fn => { reopen = fn; },
    getLocalOverlayContext: async () => ({ guide }),
    getOverlayContext: () => new Promise(() => {}),
  });
  assert.match(overlay.root.innerHTML, /Keyboard action/);
  assert.doesNotMatch(overlay.root.innerHTML, /Pad action|Look up|library-search/);
  assert.ok(overlay.root.innerHTML.indexOf("Keyboard action") < overlay.root.innerHTML.indexOf("Switch game"));
  overlay.clickTab("library");
  guide.inputMode = "controller";
  reopen();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(overlay.root.innerHTML, /Pad action/);
  assert.doesNotMatch(overlay.root.innerHTML, /Keyboard action/);
});
