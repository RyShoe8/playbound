// Only the exact pre-mission warning seen with the complete stock depot
// can be classified separately. Never discount it during mission loading.
export function missionEvidence(template) {
  const [name, world] = template.toLowerCase().split(".");
  let charactersLoaded = false, earlyCharacterWarning = false, missingDependency = false;
  let reading = false, file = "", map = "", read = false, started = false;
  return {
    observe(raw) {
      const line = raw.replace(/^\s*\d+:\d+:\d+\s+/, "").trim().toLowerCase();
      if (/^addons\/characters_f\.pbo - \d+$/.test(line)) charactersLoaded = true;
      if (/cannot play\/edit this mission|dependent on downloadable content that has been deleted/.test(line)) {
        if (charactersLoaded && !reading && line === "warning message: you cannot play/edit this mission; it is dependent on downloadable content that has been deleted.\\na3_characters_f") {
          earlyCharacterWarning = true;
        } else missingDependency = true;
      }
      if (line.startsWith("reading mission")) {
        reading = true;
        file = map = "";
        started = read = false;
      }
      if (!reading) return;
      if (line.startsWith("mission file:")) file = line.slice(13).trim();
      if (line.startsWith("mission world:")) map = line.slice(14).trim();
      if (line === "mission read.") read = file === name && map === world;
      if (line === "game started.") started = read;
    },
    result: () => ({started, file, map, charactersLoaded, earlyCharacterWarning, missingDependency}),
  };
}
