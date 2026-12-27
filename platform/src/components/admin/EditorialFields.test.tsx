import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { GameEditorial } from "@/components/catalog/GameEditorial";
import { gamePayloadSchema } from "@/lib/gamePayload";
import { QualityBarEditor, splitVerdict } from "./EditorialFields";

const lead = "The planning book makes every block worth fighting for.";
const extra = "The community edition also lets four friends share a city.";
const bar = {
  genuinelyFree: false, finished: true, activelyMaintained: false,
  standsAlone: true, highQuality: true, lastVerified: "2026-12-25", verdict: lead,
};

it("opens both existing paragraphs in one field and preserves the public page", () => {
  const html = renderToStaticMarkup(
    <QualityBarEditor value={bar} verdictHighlight={extra} onChange={() => {}} />
  );
  expect(html.match(/<textarea/g)).toHaveLength(1);
  const text = html.match(/<textarea[^>]*>([\s\S]*?)<\/textarea>/)?.[1] ?? "";
  expect(text).toBe(lead + "\n\n" + extra);
  const [verdict, verdictHighlight] = splitVerdict(text);
  const saved = gamePayloadSchema.pick({ qualityBar: true, verdictHighlight: true })
    .parse({ qualityBar: { ...bar, verdict }, verdictHighlight });
  const game = { title: "Example", qualityBar: saved.qualityBar ?? undefined, verdictHighlight: saved.verdictHighlight };
  expect(game.qualityBar?.verdict).toBe(lead);
  const page = renderToStaticMarkup(<GameEditorial game={game} />);
  expect(page).toContain(`<p>${lead}</p><p>${extra}</p>`);
  expect(renderToStaticMarkup(<GameEditorial game={game} edition={{}} />)).not.toContain(extra);
});

it("keeps highlight-only entries visible without creating a fake assessment", () => {
  const html = renderToStaticMarkup(
    <QualityBarEditor value={null} verdictHighlight={extra} onChange={() => {}} />
  );
  expect(html).toContain(extra);
});

it("allows removing the continuation, typing a new paragraph and pasting longer copy", () => {
  expect(splitVerdict(lead)).toEqual([lead, ""]);
  expect(splitVerdict("")).toEqual(["", ""]);
  expect(splitVerdict(lead + "\n\n")).toEqual([lead + "\n\n", ""]);
  const more = extra.repeat(20) + "\n\nMore details.";
  expect(splitVerdict(lead + "\n\n" + more)).toEqual([lead, more]);
});
