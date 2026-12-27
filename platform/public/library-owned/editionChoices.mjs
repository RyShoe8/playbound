// A choice only relates two builds of the same game. It never changes a
// dependency, hides an edition URL or treats a total conversion as a mod.
export function editionChoices(editions, selected, os) {
  const entries = (editions || []).filter(e => !e.virtual && e.status !== "archived" &&
    e.status !== "deprecated" && e.status !== "coming_soon");
  const id = e => e.editionSlug || e.slug;
  const choices = [];
  for (const e of entries) {
    const spec = e.installConfig?.playbound_installer?.fixes?.editionChoice;
    if (!spec || !spec.label || !spec.detail || !Array.isArray(spec.platforms) ||
        !spec.platforms.length || (os && !spec.platforms.includes(os))) continue;
    const base = spec.base;
    const alternate = id(e);
    if (!alternate || alternate === base || ![alternate, base].includes(selected)) continue;
    if (base !== "official" && !entries.some(other => id(other) === base &&
        (!e.gameSlug || e.gameSlug === other.gameSlug))) continue;
    choices.push({ base, alternate, label:spec.label, detail:spec.detail,
      platforms:spec.platforms, target:selected === base ? alternate : base });
  }
  return choices;
}
