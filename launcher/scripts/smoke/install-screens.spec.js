// Install and setup screens render in PlayBound's style, on Windows and macOS.
// Saves a screenshot of each so a change to any of them can be reviewed.
const { test, expect, _electron } = require('@playwright/test');
const picture = require('./picture');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { promptComponent } = require('../../services/setupComponents');
const { normalizeSpec } = require('../../services/brandedPrompt');
const { recoveryPrompt } = require('../../services/launchRecovery');

async function launch(extraEnv = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'playbound-smoke-'));
  const env = { ...process.env, PLAYBOUND_SMOKE_ROOT: root, ...extraEnv };
  delete env.ELECTRON_RUN_AS_NODE;
  const args = [path.join(__dirname, 'entry.js')];
  if (process.platform === 'linux' && process.env.CI) args.push('--no-sandbox');
  const application = await _electron.launch({ args, env });
  const page = await application.firstWindow();
  await page.setViewportSize({ width: 1280, height: 800 });
  return { application, page, root };
}

async function close({ application, root }) {
  if (application) await application.close();
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

for (const setupOs of ['windows', 'macos']) {
  test(`first-run setup explains optional programs (${setupOs})`, async ({}, testInfo) => {
    const ctx = await launch({ PLAYBOUND_SMOKE_SETUP_OS: setupOs });
    try {
      const { page } = ctx;
      const setup = page.locator('.pb-setup-overlay');
      await expect(setup.getByRole('heading', {name:/Welcome to PlayBound/})).toBeVisible();
      await expect.poll(() => setup.locator('.setup-head img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
      await expect(setup.locator("#setup-start")).toHaveText("Add 24 games");
      await page.waitForTimeout(600);
      await page.screenshot(picture(testInfo.outputPath(`welcome-${setupOs}.png`)));
      await setup.locator("#setup-tools").click();
      await expect(setup.locator('[data-pb-card="netbird"]')).toContainText('NetBird');
      await expect(setup.locator('[data-pb-card="netbird"] [data-pb-link="https://netbird.io"]')).toBeVisible();
      await page.waitForTimeout(400);
      await page.screenshot(picture(testInfo.outputPath(`first-run-${setupOs}.png`)));
      if (setupOs === 'windows') {
        const switches = setup.locator('[data-pb-pick]');
        const action = setup.locator('[data-pb-go]');
        await setup.getByText('How ViGEmBus works').click();
        await expect(setup.locator('[data-pb-card="vigem"] details ul')).toBeVisible();
        await setup.getByText('How ViGEmBus works').click();
        await expect(switches.nth(0)).not.toBeChecked();
        await expect(switches.nth(1)).not.toBeChecked();
        await expect(action).toBeDisabled();
        await switches.nth(0).check();
        await switches.nth(1).check();
        await expect(action).toBeEnabled();
        await expect(setup.locator('[data-pb-card="vigem"] [data-pb-link="https://github.com/nefarius/ViGEmBus"]')).toBeVisible();
        await setup.getByRole('button', { name: 'Install selected' }).click();
        await expect(setup.locator('[data-pb-status="vigem"]')).toContainText('Installing');
        await page.screenshot(picture(testInfo.outputPath('first-run-windows-installing.png')));
        await ctx.application.evaluate(({ app }) => app.emit('smoke:finish-driver-install'));
        await expect(setup.locator('[data-pb-status="vigem"]')).toContainText('Ready');
        await expect(setup.locator('[data-pb-status="netbird"]')).toContainText('Ready', { timeout: 10000 });
        await page.screenshot(picture(testInfo.outputPath('first-run-windows-done.png')));
      } else {
        await expect(setup.locator('[data-pb-link="https://docs.netbird.io/get-started/install/macos"]')).toBeVisible();
      }
      await setup.locator("[data-tools-back]").click();
      await setup.getByRole("button",{name:"Skip setup"}).click();
      await expect(setup).toHaveCount(0);
    } finally {
      await close(ctx);
    }
  });
}

const setupReport = application => application.evaluate(({app}) => {
  let snapshot;
  app.emit("smoke:setup-report", value => {snapshot=value;});
  return snapshot;
});

test("quick setup uses actual discovery and verification counts and respects review choices",async ({},testInfo)=>{
  const ctx=await launch({PLAYBOUND_SMOKE_SETUP_OS:"windows",PLAYBOUND_SMOKE_SIGNED_OUT:"1",PB_SETUP_WAIT:"1"});
  try {
    const {application,page}=ctx;
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    const panel=page.locator(".pb-setup-overlay");
    await expect(panel.locator("progress")).toHaveJSProperty("max",250);
    await expect(panel.locator("progress")).toHaveJSProperty("value",63);
    await expect(panel.locator("#setup-start")).toBeDisabled();
    await page.screenshot(picture(testInfo.outputPath("discovery.png")));
    await application.evaluate(({app})=>app.emit("smoke:finish-scan"));
    await expect(panel.locator("#setup-start")).toHaveText("Add 24 games");
    await expect(panel.locator("#setup-account")).toBeVisible();
    expect(await panel.evaluate(el=>el.scrollHeight<=el.clientHeight)).toBe(true);
    await page.screenshot(picture(testInfo.outputPath("quick-start.png")));
    await page.setViewportSize({width:375,height:680});
    expect(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    await page.setViewportSize({width:1000,height:650});
    await expect(panel.locator("#setup-start")).toBeInViewport({ratio:1});
    await page.screenshot(picture(testInfo.outputPath("compact.png")));
    await page.setViewportSize({width:1280,height:800});
    await panel.locator("#setup-review").click();
    await expect(panel.locator("#setup-done")).toBeInViewport({ratio:1});
    await expect(panel.getByText("Possible game",{exact:false})).toBeAttached();
    await expect(panel.locator('[value="unknown"]')).not.toBeChecked();
    await panel.locator("#setup-search").fill("store game 15");
    await panel.locator("#setup-clear").click();
    await panel.locator("#setup-search").clear();
    await expect(panel.locator("#setup-done")).toContainText("23 selected");
    await page.screenshot(picture(testInfo.outputPath("review.png")));
    await panel.locator("#setup-done").click();
    await panel.locator("#setup-start").click();
    await expect(panel.locator("progress")).toHaveJSProperty("value",4);
    await expect(panel.locator("progress")).toHaveJSProperty("max",8);
    await page.keyboard.press("Escape");
    await expect(panel).toBeVisible();
    await application.evaluate(({app})=>app.emit("smoke:finish-import"));
    await expect(panel).toHaveCount(0);
    await expect(page.locator("#view-library")).toBeVisible();
    const result=await setupReport(application);
    expect(result.scans).toBe(1);
    expect(result.selected).toHaveLength(23);
    expect(result.selected).not.toContain("unknown");
    expect(result.selected).not.toContain("local:demo-15");
    expect(result.completed).toEqual(["imported"]);
    expect(errors).toEqual([]);
  } finally {await close(ctx);}
});

test("quick setup works without drivers, installed games or an account and stays dismissed",async ()=>{
  const ctx=await launch({PLAYBOUND_SMOKE_SETUP_OS:"linux",PLAYBOUND_SMOKE_SIGNED_OUT:"1"});
  try {
    const {page,application}=ctx;
    await expect(page.locator("#setup-tools")).toHaveCount(0);
    await expect(page.locator("#setup-start")).toHaveText("Browse games");
    await page.keyboard.press("Escape");
    await expect(page.locator(".pb-setup-overlay")).toHaveCount(0);
    expect((await setupReport(application)).completed).toEqual(["skipped"]);
    await page.reload();
    await expect(page.locator("body")).toHaveAttribute("data-launch-ready","home");
    await expect(page.locator(".pb-setup-overlay")).toHaveCount(0);
    await page.evaluate(async()=>{const {api}=await import("./shared.js");await api.navigateTo("settings");});
    await page.locator("#set-run-setup").evaluate(b=>b.click());
    await page.emulateMedia({reducedMotion:"reduce"});
    await page.locator("#setup-folder").click();
    await expect(page.locator("#setup-start")).toHaveText("Add 24 games");
    await expect(page.locator("#setup-found")).toHaveCSS("animation-name","none");
    expect((await setupReport(application)).scans).toBe(3);
  } finally {await close(ctx);}
});

test("quick setup persists completion in the real launcher profile and supports a repeat visit",async ()=>{
  const ctx=await launch({PLAYBOUND_SMOKE_SETUP_OS:"windows",PLAYBOUND_SMOKE_SIGNED_OUT:"1",PB_SETUP_PERSIST:"1"});
  try {
    const {application,page}=ctx;
    const panel=page.locator(".pb-setup-overlay");
    await expect(panel.locator("#setup-start")).toHaveText("Add 24 games");
    const press=await require("./controller-fixture").connectPad(page);
    await expect(panel.locator("#setup-start")).toBeFocused();
    await press(1);
    await expect(panel).toHaveCount(0);
    expect(await page.evaluate(()=>window.playbound.getFirstRunSetup())).toEqual({show:false});
    await page.reload();
    await expect(page.locator("body")).toHaveAttribute("data-launch-ready","home");
    await expect(panel).toHaveCount(0);
    expect((await setupReport(application)).scans).toBe(1);
    expect((await page.evaluate(()=>window.playbound.getFirstRunSetup({force:true}))).show).toBe(true);
  } finally {await close(ctx);}
});

// The same option objects main.js passes to askBranded().
const PROMPTS = {
  'launch-recovery': recoveryPrompt({ title: 'Smoke Fixture Game', message: 'The game exited immediately after launch.', graphicsEnabled: true, hasFolder: true }).spec,
  'runtime-dotnet': {
    type: 'info', eyebrow: 'Game setup', icon: 'runtime',
    message: 'Microsoft .NET Desktop Runtime is needed to run this game',
    detail: 'PlayBound will download Microsoft .NET Desktop Runtime from Microsoft and keep a private copy in its data folder. It will not change your system PATH. PlayBound will show progress while it downloads and prepares the runtime.',
    component: promptComponent('dotnet'), buttons: ['Install Microsoft .NET Desktop Runtime', 'Cancel'], defaultId: 0, cancelId: 1,
  },
  'runtime-java': {
    type: 'info', eyebrow: 'Game setup', icon: 'runtime', message: 'Minecraft Classic needs Java 17+',
    detail: 'PlayBound can download and install a private copy of Temurin JDK 17 for you (about 150–200 MB). It won’t change your system Java or PATH.',
    component: promptComponent('java'), buttons: ['Install Java', 'Cancel'], defaultId: 0, cancelId: 1,
  },
  'controller-driver': {
    type: 'info', eyebrow: 'Controller support', message: 'Install ViGEmBus so your controller can work with PlayBound games',
    detail: 'ViGEmBus is an established, open-source virtual-controller driver bundled with PlayBound from its official release. It lets a phone or remote controller appear as an Xbox-compatible controller. PlayBound will show setup progress; Windows may ask for administrator approval.',
    points: ['Phone controllers and Couch Mode work in games that only understand Xbox pads.', 'Remote friends can join your game as Player 2, 3 or 4.'],
    component: promptComponent('vigem'), buttons: ['Install Controller Driver', 'Cancel'], defaultId: 0, cancelId: 1,
  },
  'controller-setup': {
    type: 'question', eyebrow: 'Controller setup', icon: 'controller', message: 'Set up your Xbox controller for OpenTyrian?',
    detail: 'PlayBound can write the button layout into OpenTyrian\'s settings so you do not have to bind it in-game. You can still change any of it afterwards, and PlayBound will not touch it again once you have.',
    buttons: ['Set it up', 'No thanks'], defaultId: 0, cancelId: 1, checkboxLabel: 'Remember for this game', checkboxChecked: true,
  },
  'run-as-admin': {
    type: 'warning', eyebrow: 'Launching', icon: 'shield', message: 'Run Freelancer as administrator?',
    detail: 'Windows would not start Freelancer.exe. Some games use a loader that has to run with administrator rights. Windows will ask you to confirm.\n\nIf that is not it, antivirus may be holding the file instead — cancel and try opening the folder and running it once yourself.',
    buttons: ['Run as administrator', 'Cancel'], defaultId: 0, cancelId: 1, checkboxLabel: 'Always run this game as administrator', checkboxChecked: true,
  },
  'disk-full': {
    type: 'warning', eyebrow: 'Install', icon: 'disk', message: 'Choose where to install your games',
    detail: 'Not enough free space on C: for this install (needs 4.2 GB, 1.1 GB free).',
    buttons: ['Change default install folder', 'Close'], defaultId: 0, cancelId: 1,
  },
  'deep-link-remove': {
    type: 'warning', tone: 'danger', eyebrow: 'Request from a link', icon: 'trash', message: 'Uninstall OpenTyrian?',
    detail: 'A link outside PlayBound asked to remove this game. Its install folder and any PlayBound mods for it will be deleted, which may include saved games.',
    buttons: ['Cancel', 'Remove'], buttonStyles: ['ghost', 'danger'], defaultId: 0, cancelId: 0,
  },
};

test('launch recovery remains readable and dismissible in Friend Size', async () => {
  const ctx = await launch();
  try {
    await expect(ctx.page.locator('#site-account-name')).toHaveText('Smoke User');
    await ctx.page.setViewportSize({ width: 380, height: 720 });
    await ctx.application.evaluate(({ BrowserWindow }, spec) => {
      const target = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('/renderer/index.html'));
      target.webContents.send('branded-prompt', { requestId: 'recovery-layout', ...spec });
    }, normalizeSpec(PROMPTS['launch-recovery']));
    const prompt = ctx.page.locator('.pb-prompt-overlay.open');
    await expect(prompt.getByRole('button', { name: 'Turn off graphics enhancement' })).toBeVisible();
    expect(await prompt.locator('.pb-prompt-sheet').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await prompt.getByRole('button', { name: 'Not now' }).click();
    await expect(ctx.page.locator('.pb-prompt-overlay')).toHaveCount(0);
  } finally { await close(ctx); }
});

test('install, setup and launch prompts use PlayBound styling', async ({}, testInfo) => {
  const ctx = await launch();
  try {
    const { application, page } = ctx;
    // Booted: the renderer has wired its prompt listener by the time the account shows.
    await expect(page.locator('#site-account-name')).toHaveText('Smoke User');
    for (const [name, opts] of Object.entries(PROMPTS)) {
      // Exactly what services/brandedPrompt.js sends the window for these options.
      await application.evaluate(({ BrowserWindow }, spec) => {
        const target = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('/renderer/index.html'));
        target.webContents.send('branded-prompt', { requestId: 'screenshot', ...spec });
      }, normalizeSpec(opts));
      const prompt = page.locator('.pb-prompt-overlay.open');
      await expect(prompt.getByRole('heading', { name: opts.message })).toBeVisible();
      if (opts.component) await expect(prompt.locator(`[data-pb-link="${opts.component.url}"]`)).toBeVisible();
      expect(await prompt.locator('.pb-prompt-sheet').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      await page.waitForTimeout(350);
      await page.screenshot(picture(testInfo.outputPath(`prompt-${name}.png`)));
      await page.keyboard.press('Escape');
      await expect(page.locator('.pb-prompt-overlay')).toHaveCount(0);
    }
  } finally {
    await close(ctx);
  }
});
