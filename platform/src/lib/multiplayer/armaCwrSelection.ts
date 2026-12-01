/** Remastered's advertised content IDs, carried by the existing Join deep link. */
const SERVER_MODS: Readonly<Record<string, string>> = {
  "mfcti-1.16": "arma-cwr-mfcti",
  "ffur-85-2008": "arma-cwr-ffur",
  "playbound-ww4-2.5-cwr": "arma-cwr-ww4",
  "playbound-aa-1.25p2-ww4": "arma-cwr-amazing-animation",
};

export function armaCwrServerSelection(content: string | null | undefined): { editionSlug: string; modSlugs: string[] } {
  if (content != null && (typeof content !== "string" || content.length > 200)) throw new Error("Invalid ARMA server content selection.");
  let editionSlug = "official";
  const mods = new Set<string>();
  for (const id of new Set((content || "").toLowerCase().split(";").map(value => value.trim()).filter(Boolean))) {
    if (["official", "base", "__base__"].includes(id)) continue;
    const edition = id === "fdf-mod-1.3" ? "fdfmod" : id === "csla-2.2" ? "csla-ii" : null;
    if (edition) {
      if (editionSlug !== "official") throw new Error("This server mixes incompatible ARMA editions.");
      editionSlug = edition;
    } else {
      const mod = Object.hasOwn(SERVER_MODS, id) ? SERVER_MODS[id] : Object.values(SERVER_MODS).includes(id) ? id : null;
      if (!mod) throw new Error("This ARMA server requires content PlayBound cannot install automatically: " + id);
      mods.add(mod);
    }
  }
  if (editionSlug !== "official" && mods.size) throw new Error("This ARMA edition cannot be combined with additional mods.");
  if (mods.size > 1 && !(mods.size === 2 && mods.has("arma-cwr-ffur") && mods.has("arma-cwr-mfcti"))) {
    throw new Error("This server mixes incompatible ARMA mods.");
  }
  return { editionSlug, modSlugs: [...mods] };
}

export function armaCwrJoinContent(editionSlug?: string | null, modSlugs: string[] = []): string {
  if (editionSlug === "fdfmod") return "fdf-mod-1.3";
  if (editionSlug === "csla-ii") return "csla-2.2";
  return modSlugs.join(";") || "official";
}
