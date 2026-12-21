import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CoverImage } from "./CoverImage";

describe("CoverImage", () => {
  it.each([
    "https://re-volt.io/user/pages/home/showcase4.png",
    "https://hurrycurry.org/assets/images/cover-centered.webp",
  ])("loads %s directly because the optimizer rejects its host", (src) => {
    const html = renderToStaticMarkup(<CoverImage src={src} alt="Re-Volt cover art" sizes="24px" />);
    expect(html).toContain(`src="${src}"`);
    expect(html).not.toContain("/_next/image");
  });

  // Catalog art can live on any host, so a bare next/image breaks on some games.
  it.each([
    "src/components/admin/ConnectPartyHistory.tsx",
    "src/components/developer/DeveloperGameEditorForm.tsx",
    "src/app/developer/page.tsx",
  ])("is what %s uses for catalog art", (file) => {
    const source = readFileSync(resolve(process.cwd(), file), "utf8");
    expect(source).toContain("<CoverImage");
    expect(source).not.toContain('from "next/image"');
  });
});
