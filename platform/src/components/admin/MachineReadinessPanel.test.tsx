import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { machineReadiness } from "@/lib/selfHosted/machineReadiness";
import { MachineReadinessPanel } from "./MachineReadinessPanel";

it("shows host requirements without treating Arena verification as a machine pass", () => {
  const data = machineReadiness(key => ({
    recipe: key === "battlefield-1943:reborn" ? "battlefield-1943-reborn" : key.split(":")[0],
    published: true, reason: "Ready", verified: true,
  }), {});
  const html = renderToStaticMarkup(<MachineReadinessPanel data={data} canManage={false} />);
  expect(html).toContain("Battlefield 1943 Reborn");
  expect(html).toContain("Owner files");
  expect(html).toContain("Startup verified");
  expect(html).toContain("No results imported");
  expect(html).not.toContain(">Passed<");
  expect(html).not.toContain("Open qualification workflow");
  const admin = renderToStaticMarkup(<MachineReadinessPanel data={data} canManage />);
  expect(html).not.toContain("Open reports");
  expect(admin).toContain("Open reports");
  expect(admin).toContain("Files stay in this tab");
  expect(admin).toContain("main/Pak0.pk3");
  expect(admin).toContain("openmohaa.archive");
  expect(admin).toContain("actions/workflows/self-hosted-qualification.yml");
});
