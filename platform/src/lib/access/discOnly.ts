/** A locator may identify the original game. It must never be offered as a download. */
export function needsPcDisc(slug:string) {
  return slug === "crimson-skies" || slug === "mechwarrior-3" || slug === "mechwarrior-2-mercenaries" ||
    slug === "freelancer";
}
