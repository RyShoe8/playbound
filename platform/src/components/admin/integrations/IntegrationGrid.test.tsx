import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { INTEGRATION_SYSTEMS, type GameIntegrationReport } from "@/lib/integrations/types";
import { IntegrationGrid } from "./IntegrationGrid";

it("uses published, visible parent games for both the Party panel and status rows", () => {
  const systems = Object.fromEntries(INTEGRATION_SYSTEMS.map(s => [s, { status: "live", detail: "", source: "" }])) as GameIntegrationReport["systems"];
  const report = (slug: string, catalogStatus = "published", state: "network" | "conflict" | "excluded" = "network"): GameIntegrationReport => ({
    slug, title: slug, catalogStatus, systems, installPlatforms: [], done: 1, total: 1,
    partyCheck: { state, launchable: state === "network", multiplayer: true, modes: [], detail: "" },
  });
  const html = renderToStaticMarkup(<IntegrationGrid reports={[
    report("visible"), report("visible"), report("needs-work", "published", "conflict"),
    report("testing-only", "testing"), report("off-site", "published", "excluded"),
  ]} />);
  expect(html).toContain("1 of 2 games eligible");
  expect(html).toContain("Compare with public launcher and marketing");
  expect(html).toContain("Setup conflict");
  expect(html.match(/\/visible\/status/g)).toHaveLength(1);
  expect(html).toContain("/needs-work/status");
  expect(html).not.toContain("testing-only");
  expect(html).toContain("1 published game outside the public catalog");
  expect(html).toContain("/off-site/status");
  expect(html).toContain("Preview evidence scoring");
});
