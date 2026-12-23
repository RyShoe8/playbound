// Shared by the website and the launcher. Keep both copies identical.
// Render an empty field on every profile change. Never put an existing secret
// into the DOM or the server details payload.
const WORLD = ["World password", "8–32 letters, numbers, underscores or hyphens. Share it only with invited players.", 8, 32, "[A-Za-z0-9_\\-]{8,32}"];
const STEAM = ["https://steamcommunity.com/dev/managegameservers", "Get a token from Steam"];
const FIELDS = {
  "7-days-to-die": WORLD,
  "project-zomboid": WORLD,
  satisfactory: ["Factory administrator password", "8–32 letters, numbers, underscores or hyphens. Keep this admin password private.", 8, 32, "[A-Za-z0-9_\\-]{8,32}"],
  palworld: WORLD,
  "ark-survival-evolved": WORLD,
  "ark-survival-ascended": WORLD,
  enshrouded: WORLD,
  valheim: WORLD,
  "aneurism-iv": ["SteamID64 and game server login token", "Enter your 17-digit SteamID64, a colon and a unique server token for app 2773280 (SteamID64:GSLT). Never enter your Steam password.", 50, 50, "76561[0-9]{12}:[a-fA-F0-9]{32}", STEAM],
  "unfortunate-spacemen": ["Steam game server login token", "Use a separate token for each server, with Steam app ID 408900. Never enter your Steam password.", 32, 32, "[a-fA-F0-9]{32}", STEAM],
  unturned: ["Steam game server login token", "Use a separate token for each server, with Steam app ID 304930.", 20, 64, "[a-fA-F0-9]{20,64}", STEAM],
  "dont-starve-together": ["Klei cluster token", "Paste the contents of cluster_token.txt, not your Klei password.", 1, 4096, "", ["https://accounts.klei.com/account/game/servers?game=DontStarveTogether", "Get a token from Klei"]],
};

/** @param {string} [slug] */
export function rentalCredential(slug) {
  if (!slug || !Object.hasOwn(FIELDS, slug)) return "";
  const [label, hint, min, max, pattern, link] = FIELDS[slug];
  return `<label class="workspace-field">${label}<input type="password" name="token" class="input-text" required autocomplete="new-password" spellcheck="false" minlength="${min}" maxlength="${max}" ${pattern ? 'pattern="' + pattern + '"' : ""}></label><p class="view-sub">${hint} PlayBound encrypts this value before saving it.${link ? ` <a href="${link[0]}" target="_blank" rel="noopener noreferrer">${link[1]}</a>` : ""}</p>`;
}
