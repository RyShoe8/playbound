// Only a warm, complete handoff can stay above the current view. The main
// process still validates the executable and the selected edition on launch.
export function readyAction(ctx, installed) {
  if (!ctx?.slug || !ctx.entry || ctx.installed !== true || ctx.modError || ctx.modSlugs?.length) return false;
  if (ctx.action !== "play" && ctx.action !== "join") return false;
  if (ctx.action === "join") {
    const port = Number(ctx.join?.port);
    if (!ctx.join?.host || !Number.isInteger(port) || port < 1 || port > 65535 || ctx.join.autoPick) return false;
  }
  return Array.isArray(installed) && installed.some(game =>
    game?.slug === ctx.slug && !game.pending && (!ctx.editionSlug || game.editionSlug === ctx.editionSlug)
  );
}
