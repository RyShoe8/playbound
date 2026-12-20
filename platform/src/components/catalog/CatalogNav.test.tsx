import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CatalogNav } from "./CatalogNav";

const items = ["overview", "mods", "controls", "reviews", "media", "saves-guide"]
  .map(key => ({ key, href: "/games/example/" + key }));

it("keeps every destination in the server HTML and identifies the selected section", () => {
  const html = renderToStaticMarkup(<CatalogNav surface="Game" active="reviews" items={items} />);
  for (const item of items) expect(html.split(`href="${item.href}"`)).toHaveLength(2);
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  expect(html).toContain('aria-label="Community, reviews"');
  expect(html.match(/<summary/g)).toHaveLength(3);
});

it("omits empty menus and keeps the flat navigation option", () => {
  const direct = renderToStaticMarkup(<CatalogNav surface="Mod" active="overview" grouped={false} items={items} />);
  expect(direct).not.toContain("<summary");
  const limited = renderToStaticMarkup(<CatalogNav surface="Game" active="overview" items={items.slice(0, 3)} />);
  expect(limited.match(/<summary/g)).toHaveLength(1);
});

it("keeps a lone edition install action out of a one-item menu", () => {
  const html = renderToStaticMarkup(<CatalogNav surface="Edition" active="overview"
    items={[items[0], { key: "install", href: "?tab=install" }]} />);
  expect(html).not.toContain("<summary");
  expect(html).toContain('href="?tab=install"');
});
