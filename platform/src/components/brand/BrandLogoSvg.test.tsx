import { readFileSync } from "node:fs";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import master from "../../../branding/arcade-master.json";
import { BrandLogoSvg } from "./BrandLogoSvg";

const asset = (name: string) => readFileSync(new URL(`../../../${name}`, import.meta.url));

describe("PlayBound cabinet", () => {
  it("uses the same generated artwork in the launcher and on the website", () => {
    for (const [web, native] of [
      ["public/brand/playbound-arcade-compact-on-dark.svg", "logo-on-dark.svg"],
      ["public/brand/playbound-arcade-compact-on-light.svg", "logo-on-light.svg"],
      ["public/brand/playbound-arcade-avatar.svg", "icon.svg"],
      ["src/app/icon.svg", "icon-small.svg"],
      ["src/app/favicon.ico", "icon.ico"],
    ]) {
      const file = asset(web);
      expect(file.equals(asset(`../launcher/assets/${native}`)), web).toBe(true);
      if (web.endsWith(".svg")) {
        for (const layer of master.cabinet.layers) expect(file.includes(layer.d), web).toBe(true);
      }
    }
  });

  it("keeps the controller cabinet inside the maskable icon's safe circle", async () => {
    const { data, info } = await sharp(asset("public/icon.png")).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([512, 512]);
    // Each row of the sky gradient has the same colour on both sides of the cabinet.
    let radius = 0;
    for (let y = 0; y < info.height; y++) {
      const row = y * info.width * 3;
      for (let x = 0; x < info.width; x++) {
        const pixel = row + x * 3;
        if (Math.abs(data[pixel] - data[row]) > 5 || Math.abs(data[pixel + 2] - data[row + 2]) > 5) {
          radius = Math.max(radius, Math.hypot(x - 255.5, y - 255.5));
        }
      }
    }
    expect(radius).toBeGreaterThan(180);
    expect(radius).toBeLessThanOrEqual(512 * 0.4);
  });

  it("renders the blue screen on share cards through the Next image renderer", async () => {
    const image = new ImageResponse(<BrandLogoSvg width={300} />, { width: 300, height: 68 });
    const { data } = await sharp(Buffer.from(await image.arrayBuffer()))
      .extract({ left: 25, top: 26, width: 8, height: 6 })
      .removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const blue = Array.from(data).filter((value, i) =>
      i % 3 === 2 && value > 200 && data[i - 2] < 70 && data[i - 1] > 75);
    expect(blue.length).toBeGreaterThan(30);
  });
});
