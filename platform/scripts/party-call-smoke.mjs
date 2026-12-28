// Optional integration run from Nucleas services/media/smoke.mjs. The localhost
// bridge exercises the production document and SDK with synthetic identities.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
export async function testCallDock({ browser, control, project, url }) {
  const party = "a".repeat(24);
  const assets = new URL("../public/library-owned/voice/", import.meta.url);
  const mime = {
    "index.html": "text/html",
    "voice.css": "text/css",
    "voice.mjs": "text/javascript",
    "media-v1.mjs": "text/javascript",
  };
  const server = createServer(async (req, res) => {
    const path = req.url;
    if (path === "/") {
      res.setHeader("content-type", "text/html");
      res.end(`<button onclick="history.pushState({},'', '/library')">Library</button>
        <iframe allow="microphone; display-capture; autoplay" width="360" height="530"
          onload="this.contentWindow.postMessage({type:'pb-voice',action:'start',party:'${party}'},location.origin)"
          src="/library-owned/voice/index.html"></iframe>`);
      return;
    }
    const asset = path.split("/").at(-1);
    if (Object.hasOwn(mime, asset)) {
      res.setHeader("content-type", mime[asset]);
      const body = readFileSync(new URL(asset, assets), "utf8");
      res.end(
        asset === "index.html"
          ? body.replace(
              "wss://browser.nucleas.app https://browser.nucleas.app",
              url + " " + url.replace("ws:", "http:"),
            )
          : body,
      );
      return;
    }
    if (!path.startsWith("/api/parties/" + party + "/media/")) return res.writeHead(404).end();
    res.setHeader("content-type", "application/json");
    const subject = req.headers["x-test-player"];
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    try {
      if (asset === "connect") {
        const { ticket } = control.issue(project, {
          subject,
          name: subject,
          tier: subject === "Ari" ? "premium" : "free",
          room: party,
        });
        return res.end(JSON.stringify(await control.join(ticket)));
      }
      if (asset === "share") await control.share(body.session, body.enabled);
      if (asset === "leave") await control.leave(body.session);
      res.end("{}");
    } catch (e) {
      res.writeHead(e.status || 500).end(JSON.stringify({ error: e.message }));
    }
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const pages = [],
    errors = [];
  async function open(name) {
    const page = await browser.newPage({ extraHTTPHeaders: { "x-test-player": name } });
    pages.push(page);
    page.setDefaultTimeout(10000);
    page.on("popup", () => errors.push("unexpected popup"));
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("http://127.0.0.1:" + server.address().port + "/");
    const dock = page.frames()[1];
    await dock.getByText("Connected", { exact: true }).waitFor();
    assert.equal(await dock.locator("#mic").innerText(), "Unmute");
    return { dock, page };
  }
  try {
    const a = await open("Sam"),
      b = await open("Ari");
    await a.dock.locator("#mic").click();
    await b.dock.waitForFunction(() => document.querySelector("audio")?.srcObject?.active);
    await a.dock.locator("#size").click();
    await a.page.getByText("Library").click();
    assert.equal(await a.dock.locator("#status").innerText(), "Connected");
    await a.dock.locator("#share").click();
    await b.dock.getByText("Watch screen").waitFor();
    assert.equal(await b.dock.locator("video").count(), 0);
    await b.dock.getByText("Watch screen").click();
    await b.dock.waitForFunction(() => document.querySelector("video")?.videoWidth > 0);
    await b.dock.locator("#size").click();
    await b.dock.waitForFunction(() => !document.querySelector("video"));
    await b.dock.locator("#size").click();
    await b.dock.getByText("Watch screen").click();
    await b.dock.waitForFunction(() => document.querySelector("video")?.videoWidth > 0);
    if (process.env.MEDIA_SHOTS) await b.page.screenshot({ path: process.env.MEDIA_SHOTS + "/dock.png" });
    await b.dock.getByText("Stop watching").click();
    await b.dock.waitForFunction(() => !document.querySelector("video"));
    assert.equal(await b.dock.locator("audio").count(), 1);
    assert.equal(await b.dock.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    for (const { dock } of [a, b]) await dock.locator("#leave").click();
    await wait(600);
    assert.equal(control.usage(project).participants, 0);
    assert.deepEqual(errors, []);
    console.log("PlayBound dock, navigation, microphone, opt-in screen, narrow layout and leave passed");
  } finally {
    await Promise.all(pages.map((p) => p.close()));
    server.close();
  }
}
