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
