// Render an empty field on every profile change. Never put an existing secret
// into the DOM or the server details payload.
export function rentalCredential(slug) {
  const fields = {
    "7-days-to-die": ['World password', '8–32 letters, numbers, underscores or hyphens. Share it only with invited players.', 8, 32, '[A-Za-z0-9_\\-]{8,32}'],
    "project-zomboid": ['World password', '8–32 letters, numbers, underscores or hyphens. Share it only with invited players.', 8, 32, '[A-Za-z0-9_\\-]{8,32}'],
    "satisfactory": ['Factory administrator password', '8–32 letters, numbers, underscores or hyphens. Keep this admin password private.', 8, 32, '[A-Za-z0-9_\\-]{8,32}'],
    "palworld": ['World password', '8–32 letters, numbers, underscores or hyphens. Share it only with invited players.', 8, 32, '[A-Za-z0-9_\\-]{8,32}'],
    "ark-survival-evolved": ['World password', '8–32 letters, numbers, underscores or hyphens. Share it only with invited players.', 8, 32, '[A-Za-z0-9_\\-]{8,32}'],
    "ark-survival-ascended": ['World password', '8–32 letters, numbers, underscores or hyphens. Share it only with invited players.', 8, 32, '[A-Za-z0-9_\\-]{8,32}'],
    "enshrouded": ['World password', '8–32 letters, numbers, underscores or hyphens. Share it only with invited players.', 8, 32, '[A-Za-z0-9_\\-]{8,32}'],
    valheim: ['World password', '8–32 letters, numbers, underscores or hyphens. Share it only with invited players.', 8, 32, '[A-Za-z0-9_\\-]{8,32}'],
    'aneurism-iv': ['SteamID64 and game server login token', 'Enter your 17-digit SteamID64, a colon and a unique server token for app 2773280 (SteamID64:GSLT). Never enter your Steam password.', 50, 50, '76561[0-9]{12}:[a-fA-F0-9]{32}'],
    unturned: ['Steam game server login token', 'Use a separate token for each server, with Steam app ID 304930.', 20, 64, '[a-fA-F0-9]{20,64}'],
    'dont-starve-together': ['Klei cluster token', 'Paste the contents of cluster_token.txt, not your Klei password.', 1, 4096, ''],
  };
  if (!Object.hasOwn(fields, slug)) return '';
  const [label, hint, min, max, pattern] = fields[slug];
  return `<label class="workspace-field">${label}<input type="password" name="token" class="input-text" required autocomplete="new-password" spellcheck="false" minlength="${min}" maxlength="${max}" ${pattern ? 'pattern="'+pattern+'"' : ''}></label><p class="view-sub">${hint} PlayBound encrypts this value before saving it.</p>`;
}
