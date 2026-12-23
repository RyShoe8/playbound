import { expect, it } from "vitest";
import { forComputer, checkDisplay } from "./display";
import { evaluateCompatibility } from "./compatibility";
import { parseFreeTextRequirementsBlock } from "./parseFreeTextRequirements";

const lines = {
  min: "Windows 10 x64, Intel or AMD Athlon quad-core, 8 GB RAM, GTX 660 / HD 7850 / Intel HD 4000, 1 GB VRAM, DX10, 50 GB listed. Allow 60 GB or more for current files. Experimental Mac port requires Big Sur 11, M1 or dual-core i5 1.4 GHz, 8 GB RAM, Intel HD 5000, 1 GB VRAM and 45 GB. Internet and Steam required.",
  recommended: "Windows 10/11 x64, i7-7700K or Ryzen 3 3300X, 16 GB RAM, GTX 1060 or RX 580 with 6 GB VRAM, DX11 and 80 GB SSD. Mac Big Sur 11, M2 or six-core i5 3.7 GHz, 16 GB RAM, Radeon Pro 580X, 2 GB VRAM and 130 GB.",
};
const req = parseFreeTextRequirementsBlock(lines);
it("compares only the relevant platform, flags the shortfall first and never repeats a row", () => {
  const windows = forComputer(req, lines, "windows");
  const pc = {osFamily:"windows", ramMB:16383, storageMB:14*1024, vramMB:4096};
  const result = evaluateCompatibility(pc, windows);
  const {bars,notes} = checkDisplay(result);
  expect(bars).toHaveLength(3);
  expect(bars[0]).toMatchObject({have:"14 GB", min:"60 GB", rec:"80 GB", status:"46 GB short"});
  expect(bars[1]).toMatchObject({have:"15.99 GB", rec:"16 GB",state:"minimum"});
  expect(bars[2]).toMatchObject({have:"4 GB", min:"1 GB",rec:"6 GB",state:"minimum"});
  expect(notes.join(" ")).not.toMatch(/130 GB|14 GB/);
  const mac = forComputer(req,lines,"macos");
  expect(mac?.min?.storageMB).toBe(45*1024);
  expect(mac?.recommended?.storageMB).toBe(130*1024);
  expect(mac?.recommended?.vramMB).toBe(2048);
  expect(forComputer(req,lines,"linux")?.recommended).toBeUndefined();
});
it("distinguishes missing measurements from zero free space and checks minimum even if recommended omits disk", () => {
  const requirements = {min:{storageMB:2048},recommended:{ramMB:2048}};
  const result = evaluateCompatibility({storageMB:0,ramMB:4096},requirements);
  expect(result.verdict).toBe("limited");
  expect(checkDisplay(result).bars[0].status).toBe("2 GB short");
  expect(checkDisplay(evaluateCompatibility({},requirements)).bars[0].state).toBe("unknown");
});
