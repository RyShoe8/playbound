import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PROFILE_PICTURES } from "../../public/library-owned/profilePictures.mjs";
import { avatarUrl, craftedPicture, isProfilePicture } from "./avatarUrl";

const id = "a".repeat(24);
const upload = `/api/avatars/${id}?v=${"1".repeat(8)}-1111-1111-1111-${"1".repeat(12)}`;

describe("profile pictures", () => {
  it("offers fifty pictures, each with its own name and artwork", () => {
    expect(PROFILE_PICTURES).toHaveLength(50);
    expect(new Set(PROFILE_PICTURES.map((p) => p.id)).size).toBe(50);
    expect(new Set(PROFILE_PICTURES.map((p) => p.name)).size).toBe(50);
    for (const p of PROFILE_PICTURES) expect(existsSync(`public${craftedPicture(p.id)}`), p.id).toBe(true);
    expect(readdirSync("public/avatars")).toHaveLength(50);
  });

  it("keeps the artwork free of scripts, links and embedded files", () => {
    for (const p of PROFILE_PICTURES) {
      expect(readFileSync(`public/avatars/${p.id}.svg`, "utf8"), p.id).not.toMatch(/<script|<image|<use|href|\son\w+=/i);
    }
  });

  it("accepts only listed pictures and the player's own upload", () => {
    expect(avatarUrl("/avatars/fox.svg", id)).toBe("/avatars/fox.svg");
    expect(avatarUrl(upload, id)).toBe(upload);
    expect(avatarUrl(upload, "b".repeat(24))).toBeNull();
    for (const bad of ["/avatars/nope.svg", "/avatars/../brand/x.svg", "https://example.invalid/a.png", null, 4]) {
      expect(isProfilePicture(bad)).toBe(false);
    }
    expect(craftedPicture("../fox")).toBeNull();
    expect(craftedPicture(null)).toBeNull();
  });
});
