import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { OverviewDescription } from "./OverviewDescription";

it("keeps new paragraphs without echoing the change summary or teaser", () => {
  const html = renderToStaticMarkup(<OverviewDescription title="Combined Arms"
    text={"New factions.\n\nA cross-era mashup.\n\n Two campaigns.\r\n\r\nTwo campaigns."}
    summaries={["New factions.", "A cross-era mashup."]} />);
  expect(html).toContain("About Combined Arms");
  expect(html).not.toMatch(/factions|mashup/);
  expect(html.match(/Two campaigns/g)).toHaveLength(1);
});

it("omits an empty section when the hero covers the entire description", () => {
  expect(renderToStaticMarkup(<OverviewDescription title="Game" text="  One   level. " summaries={["One level."]} />)).toBe("");
});

it("renders structured descriptions inline and keeps the heading with its list", () => {
  const html = renderToStaticMarkup(<OverviewDescription title="Combined Arms"
    text={"About Combined Arms\r\n\r\nOne.\r\n\r\nTwo.\r\n\r\n## Factions\r\n- GDI — Walkers\r\n- Nod — Stealth\r\n\r\n<iframe>\r\n## Empty"}
    summaries={[]} />);
  expect(html).toContain("<p>One.</p><p>Two.</p><details><summary><span class=\"story-expand\">Read more</span><span class=\"story-collapse\">Show less</span></summary>");
  expect(html).toContain("<h3>Factions</h3><ul><li><strong>GDI — </strong>Walkers</li><li><strong>Nod — </strong>Stealth</li></ul>");
  expect(html).toContain("&lt;iframe&gt;");
  expect(html).not.toMatch(/<iframe>|Empty|##|<p>About Combined Arms/);
});

it("keeps a short list visible without an empty disclosure", () => {
  const html = renderToStaticMarkup(<OverviewDescription title="Game"
    text={"## Requirements\n• One controller\n• Two players"} summaries={[]} />);
  expect(html).toContain("<h3>Requirements</h3><ul><li>One controller</li><li>Two players</li></ul>");
  expect(html).not.toContain("<details");
});
