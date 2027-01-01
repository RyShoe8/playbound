import type { ServerOption } from "@/lib/gameHost/catalogSnapshot";
import checks from "../../../game-host/tools/catalog-room-results.json";

// Update only the two superseded catalog notes. A later operator note or
// a different recipe must win, even if this build still has a test report.
const resolvedNotes = new Map([
  ["mount-and-blade-warband", {
    prior: "The free TaleWorlds 1.174 Windows server initialized logs under Wine but never opened its game port. Verify the Native module on Windows or resolve the Wine startup stall.",
    detail: "Warband 1.174 ran a private Native mission under Wine and released UDP 7240 at shutdown. Six and ten slots were requested. Verify actual player counts and a client join.",
  }],
  ["mount-and-blade-ii-bannerlord", {
    prior: "Linux build 26569029 started loading Battle but reported missing module files and never opened the game port. Verify the server package and retest with a private TaleWorlds token.",
    detail: "Linux build 26569029 loaded multiplayer with the ASP.NET Core runtime and reached service discovery offline. Test with an authorized TaleWorlds token, then check the game port and an actual join.",
  }],
]);

type Option = Pick<ServerOption, "name" | "ready" | "verified" | "reason" | "testLabel"> &
  Partial<Pick<ServerOption, "key" | "recipe" | "testPassed">>;

// Historical operator evidence only. Never use this for readiness, rentals,
// a different edition, or in place of an actual result from this host.
function privateTrial(row: Option) {
  if (row.ready || row.key !== row.recipe + ":base" || row.testLabel !== "No startup result on this host") return "";
  const progress = row.recipe && resolvedNotes.get(row.recipe);
  if (progress && progress.prior === row.reason) return progress.detail;
  const result = checks.rooms.find(r => r.slug === row.recipe && r.privateOnly && r.empty &&
    r.survivorRechecked && r.portsReleased);
  // More recent catalog reviews already include a paired test and the
  // next step. Keep those notes intact without repeating an older run.
  if (!result || row.reason.startsWith("Private Linux tests passed.")) return "";
  const [a,b] = result.slots;
  return "Private test " + checks.checkedUtc + " passed at 0/" + a + " and 0/" + b +
    " simultaneously. Both rooms were isolated and released their ports. " + row.reason;
}

export function serverIntegrationDetail(options: Option[]) {
  const pending = options.filter((row) => !row.ready || !row.verified);
  if (!options.length) return "No matching server inventory. Review the recipe.";
  return (pending.length ? pending : options).map(row => {
    const { name, reason, testLabel } = row;
    if (row.testPassed === false && testLabel === "Startup failed" && reason !== "Startup test failed")
      return name + " · Startup test failed · " + reason;
    if (reason === "Ready") return name + " · " + testLabel;
    if (testLabel === "Startup verified") return name + " · Startup passed. " + reason;
    if (reason === "Startup test failed" || testLabel === "Startup blocked")
      return name + " · " + reason;
    const staging = privateTrial(row);
    if (staging) return name + " · " + staging + " · No customer host result";
    return name + " · " + reason + " · " + testLabel;
  }).join(" / ");
}
