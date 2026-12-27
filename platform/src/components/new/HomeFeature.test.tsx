import { renderToStaticMarkup } from "react-dom/server";
import { SessionProvider } from "next-auth/react";
import { expect, it } from "vitest";
import { CompatibilityProvider } from "@/hooks/useCompatibilityFilter";
import { HomeFeature } from "./HomeFeature";

it("keeps all recent games in the shared horizontal shelf without a second library link", () => {
  const resume = Array.from({ length: 9 }, (_, i) => ({
    slug: `game-${i}`, title: `Game ${i}`, platforms: ["Windows"],
    editionName: "", editionSlug: null, cover: "",
  }));
  const html = renderToStaticMarkup(
    <SessionProvider session={null}>
      <CompatibilityProvider>
        <HomeFeature games={[]} resume={resume}>{null}</HomeFeature>
      </CompatibilityProvider>
    </SessionProvider>,
  );
  expect(html).not.toContain('href="/library"');
  expect(html).toContain("phone-shelf");
  expect(html).toContain('aria-label="Previous recently played games"');
  expect(html).toContain('aria-label="Next recently played games"');
  expect(html.match(/aria-pressed=/g)).toHaveLength(resume.length);
  expect(html).toContain('href="/games/game-0"');
});
