import { describe, expect, it } from "vitest";
import { describeRuleChange, logExcerpt } from "../../../public/library-owned/worldTools.mjs";

describe("Pending server changes", () => {
  const base = { key: "example", label: "Example", apply: "restart", backend: "config-file" } as const;
  it("does not include either side of free-form edits", () => {
    const def = { ...base, type: "string", default: "old-private" } as const;
    expect(describeRuleChange(def, undefined, "new-private")).toBe("Value changed");
    expect(describeRuleChange(def, "old-private", "")).toBe("Value cleared");
  });
  it("preserves false and zero and uses option labels", () => {
    expect(describeRuleChange({ ...base, type: "boolean", default: true }, false, true)).toBe("Off → On");
    expect(describeRuleChange({ ...base, type: "number", default: 10 }, 0, 1)).toBe("0 → 1");
    expect(describeRuleChange({ ...base, type: "enum", default: 0, options: [
      { value: 0, label: "Off" }, { value: 1, label: "Easy" },
    ] }, undefined, 1)).toBe("Off → Easy");
  });
});

describe("Server log excerpts", () => {
  it("does not leak context on filtering, even with repeated lines", () => {
    const lines = ["first", "error", "error", "other", "error", "last"];
    expect(logExcerpt(lines, "Problems", "", false, true)).toBe("error  ×2\nerror");
    expect(logExcerpt(lines, "All lines", "", false, false)).toBe(lines.join("\n"));
    expect(logExcerpt(lines, "Problems", "missing", true, true)).toBe("");
  });
  it("merges overlapping context and separates unrelated excerpts", () => {
    const lines = ["WARN", "a", "ERROR", "b", "c", "hidden", "d", "e", "fatal"];
    expect(logExcerpt(lines, "Problems", "", true, false)).toBe("› WARN\n  a\n› ERROR\n  b\n  c\n···\n  d\n  e\n› fatal");
  });
  it("combines mod filters and case insensitive text", () => {
    expect(logExcerpt(["Workshop loaded", "Loaded map", "Plugin failed"], "Mods & plugins", "LOADED", false, false)).toBe("Workshop loaded");
  });
});
