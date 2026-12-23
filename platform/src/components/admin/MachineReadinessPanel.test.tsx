import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { machineReadiness } from "@/lib/selfHosted/machineReadiness";
import { PackageDetails } from "./PreparedGameReport";
import { MachineReadinessPanel } from "./MachineReadinessPanel";

it("shows host requirements without treating Arena verification as a machine pass", () => {
  const data = machineReadiness(
    (key) => ({
      recipe:
        key === "battlefield-1943:reborn"
          ? "battlefield-1943-reborn"
          : key.split(":")[0],
      published: true,
      reason: "Ready",
      verified: true,
    }),
    {},
  );
  const html = renderToStaticMarkup(
    <MachineReadinessPanel data={data} canManage={false} />,
  );
  expect(html).toContain("Battlefield 1943 Reborn");
  expect(html).toContain("Export CSV");
  expect(html).toContain("Filter options");
  expect(html).toContain("Owner files");
  expect(html).toContain("Forge &amp; Orbit");
  expect(html).toContain("No results imported");
  expect(html).not.toContain(">Passed<");
  expect(html).not.toContain("Open qualification workflow");
  const admin = renderToStaticMarkup(
    <MachineReadinessPanel data={data} canManage />,
  );
  expect(html).not.toContain("Open reports");
  expect(admin).toContain("Open reports");
  expect(admin).toContain("Files stay in this tab");
  const details = renderToStaticMarkup(
    <>
      {data.rows.map((m) => (
        <PackageDetails key={m.id} id={m.id} />
      ))}
    </>,
  );
  expect(details).toContain("main/Pak0.pk3");
  expect(details).toContain("openmohaa.archive");
  expect(admin).toContain("actions/workflows/self-hosted-qualification.yml");
});
