import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { inPreview } from "@/lib/preview";
import { CatalogNav } from "./CatalogNav";

vi.mock("@/lib/preview", () => ({ inPreview: vi.fn() }));
beforeEach(() => {
  vi.mocked(inPreview).mockImplementation(area => area === "catalog");
});

const items = ["overview", "mods", "controls", "reviews", "media", "saves-guide", "discussion", "guides", "news"]
  .map(key => ({ key, href: "/games/example/" + key }));

it("shows the selected secondary tab and its count in the compact menu", () => {
  const html = renderToStaticMarkup(<CatalogNav surface="Game" active="reviews"
    items={items.map(item => ({ ...item, count: item.key === "reviews" ? <span>32</span> : null }))} />);
  for (const item of items) expect(html.split(`href="${item.href}"`)).toHaveLength(2);
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  const [tabs, menu] = html.split("<details");
  for (const key of ["overview", "mods", "media", "controls"]) expect(tabs).toContain(`data-tab="${key}"`);
  for (const key of ["reviews", "discussion", "guides", "saves-guide", "news"]) expect(menu).toContain(`data-tab="${key}"`);
  expect(menu).toContain('aria-label="More, reviews"');
  expect(menu).toContain("<span>32</span>");
  expect(html.match(/<summary/g)).toHaveLength(1);
});

it("keeps every destination in the original navigation on rollback", () => {
  vi.mocked(inPreview).mockReturnValue(false);
  const html = renderToStaticMarkup(<CatalogNav surface="Game" active="reviews" items={items.map(item => ({ ...item, count: item.key === "reviews" ? <span>32</span> : null }))} />);
  for (const item of items) expect(html.split(`href="${item.href}"`)).toHaveLength(2);
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  const [tabs, menu] = html.split("<details");
  for (const key of ["overview", "mods", "media", "controls", "reviews", "discussion", "guides"]) {
    expect(tabs).toContain(`data-tab="${key}"`);
  }
  expect(tabs).toContain("<span>32</span>");
  expect(menu).toContain('aria-label="More"');
  expect(menu).toContain('data-tab="saves-guide"');
  expect(menu).toContain('data-tab="news"');
  expect(html.match(/<summary/g)).toHaveLength(1);
});

it("omits empty menus and keeps the flat navigation option", () => {
  vi.mocked(inPreview).mockReturnValue(false);
  const direct = renderToStaticMarkup(<CatalogNav surface="Mod" active="overview" grouped={false} items={items} />);
  expect(direct).not.toContain("<summary");
  const limited = renderToStaticMarkup(<CatalogNav surface="Game" active="overview" items={items.slice(0, 3)} />);
  expect(limited).not.toContain("<summary");
});

it("keeps a lone edition install action out of a one-item menu", () => {
  const html = renderToStaticMarkup(<CatalogNav surface="Edition" active="overview"
    items={[items[0], { key: "install", href: "?tab=install" }]} />);
  expect(html).not.toContain("<summary");
  expect(html).toContain('href="?tab=install"');
});
