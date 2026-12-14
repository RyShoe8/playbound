/**
 * Whether a game supports Gamepads, Controllers, or Flightsticks — one answer in one place.
 */

const CONTROLLER_PATTERNS: readonly RegExp[] = [
  /\bcontroller\b/i,
  /\bgamepad\b/i,
  /\bflightstick\b/i,
  /\bhotas\b/i,
  /\bjoystick\b/i,
  /\bwheel\b/i,
];

const FLIGHTSTICK_PATTERNS: readonly RegExp[] = [
  /\bflightstick\b/i,
  /\bhotas\b/i,
  /\bflight\s*stick\b/i,
  /\bjoystick\b/i,
];

export type ControllerInput = {
  features?: string[];
  tags?: string[];
  hasControllerSupport?: boolean | null;
  hasFlightstickSupport?: boolean | null;
  /**
   * The documented controls block (Game["controls"]). A scheme marked
   * supported here is as good as the explicit flag: the launcher's input
   * chooser already reads it, and an edition list or card that ignored it
   * told the launcher "keyboard only" for a game whose controls page lists a
   * controller layout.
   */
  controls?: { schemes?: Array<{ scheme?: string; supported?: boolean | null } | null> | null } | null;
};

/** Whether the controls block documents a scheme, and if so its answer. */
function documentedScheme(game: ControllerInput, schemes: readonly string[]): boolean | undefined {
  const list = Array.isArray(game.controls?.schemes) ? game.controls.schemes : [];
  const answers = list
    .filter((s) => s && schemes.includes(String(s.scheme)) && typeof s.supported === "boolean")
    .map((s) => s!.supported as boolean);
  if (!answers.length) return undefined;
  return answers.some(Boolean);
}

/**
 * Returns true if the game supports controllers, gamepads, or flightsticks.
 */
export function supportsController(game: ControllerInput | null | undefined): boolean {
  if (!game) return false;
  if (typeof game.hasControllerSupport === "boolean") return game.hasControllerSupport;
  const documented = documentedScheme(game, ["controller", "flightstick", "wheel"]);
  if (documented !== undefined) return documented;
  const haystack = [...(game.features ?? []), ...(game.tags ?? [])].join(" | ");
  return CONTROLLER_PATTERNS.some((pattern) => pattern.test(haystack));
}

/**
 * Returns true if the game explicitly supports flightsticks or HOTAS hardware.
 */
export function supportsFlightstick(game: ControllerInput | null | undefined): boolean {
  if (!game) return false;
  if (typeof game.hasFlightstickSupport === "boolean") return game.hasFlightstickSupport;
  const documented = documentedScheme(game, ["flightstick"]);
  if (documented !== undefined) return documented;
  const haystack = [...(game.features ?? []), ...(game.tags ?? [])].join(" | ");
  return FLIGHTSTICK_PATTERNS.some((pattern) => pattern.test(haystack));
}
