import type { ServerOption } from "@/lib/gameHost/catalogSnapshot";

type Option = Pick<ServerOption, "name" | "ready" | "verified" | "reason" | "testLabel">;

export function serverIntegrationDetail(options: Option[]) {
  const pending = options.filter((row) => !row.ready || !row.verified);
  if (!options.length) return "No matching server inventory. Review the recipe.";
  return (pending.length ? pending : options).map(({ name, reason, testLabel }) => {
    if (reason === "Ready") return name + " · " + testLabel;
    if (testLabel === "Startup verified") return name + " · Startup passed. " + reason;
    if (reason === "Startup test failed" || testLabel === "Startup check blocked")
      return name + " · " + reason;
    return name + " · " + reason + " · " + testLabel;
  }).join(" / ");
}
