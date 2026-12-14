import { showBrandedChoice } from "./installPrompt.js";

/**
 * Daggerfall editions need Bethesda's free base game files. Ask whether to
 * install them first, using the launcher's standard choice sheet. The sheet
 * queues, so separate edition requests never replace each other's question.
 * Resolves to "base-first", "edition-only" or "cancel".
 */
export function promptDaggerfallBaseChoice(name) {
  return showBrandedChoice({
    eyebrow: "Install setup",
    icon: "download",
    title: `${name} needs Daggerfall`,
    body: `The original Daggerfall game files weren’t found on this PC. PlayBound can install Bethesda’s free base game first, then continue with ${name} automatically.`,
    choices: [
      { id: "base-first", icon: "download", title: "Install both", tag: "Recommended", tagBrand: true, featured: true,
        sub: `Install the free base game, then ${name}.` },
      { id: "edition-only", icon: "disk", title: `Install ${name} only`,
        sub: "Choose this if you already have Daggerfall’s files elsewhere." },
    ],
  });
}
