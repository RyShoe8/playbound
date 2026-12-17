/**
 * Writing a detected controller into each game's own config format.
 *
 * The registry that makes adding a game small. `controllerProfiles.js` decides
 * what pad is plugged in and describes it in one vocabulary; an entry here
 * translates that vocabulary into the file a particular game reads.
 *
 * Adding a game:
 *   1. Configure the pad by hand in-game once, and keep the config file.
 *   2. Find where it lives — often the same directory saveLocations.js names.
 *   3. Write an `apply(text, profile)` that returns the file with the bindings
 *      replaced, and leaves everything else alone.
 *   4. Add a case to the test file with a real before/after.
 *
 * Two rules every entry follows, because both are ways to lose a player's
 * settings rather than improve them:
 *
 *   Never clobber deliberate changes. `apply` runs when the game has no
 *   controller configured, not on every launch, so someone who rebound their
 *   pad keeps what they chose.
 *
 *   Never write a file you did not parse. If the format is not what was
 *   expected, return null and leave the original untouched.
 */

const path = require("path");
const fs = require("fs");
const os = require("os");
const { defaultContext } = require("./saveLocations");
const { CONTROLLER_MAPPINGS } = require("./openMwConfig");
const {
  applyOpenBorP1Keys,
  playersShareJoyPort,
  isOpenBorCfg,
  p1StillKeyboard,
  p1HasBrokenDualSenseSpecial,
  p1HasDualSenseHatOnXbox,
  p1HasOldDualSenseTemplate,
} = require("./openborCfg");

/**
 * The first of these paths that exists, or null.
 *
 * Several games can keep their config in more than one place depending on how
 * they were installed — portable beside the exe, or under the user profile.
 * Guessing wrong writes a file the game never reads, so an entry lists the
 * candidates and we take whichever one is actually there. Nothing existing
 * means the game has not written a config yet, and we do not invent one.
 */
function firstExisting(candidates) {
  for (const p of candidates) {
    if (!p) continue;
    try {
      if (fs.existsSync(p)) return p;
    } catch {
      // Unreadable is the same as absent for our purposes.
    }
  }
  return null;
}

/**
 * OpenTyrian keeps `opentyrian.cfg` beside the executable — the same directory
 * saveLocations.js records for its save. The format is line-based:
 *
 *   section 'joystick' 'PS5 Controller'
 *    item 'analog' 'yes'
 *    list 'fire' 'BTN 2'
 *
 * Buttons are 1-indexed in the file and 0-indexed in the Gamepad API, hence
 * the +1 throughout. Axes are named `AX <n><sign>`, also 1-indexed.
 */
function openTyrianJoystickBlock(profile) {
  const btn = (i) => `BTN ${i + 1}`;
  const b = profile.buttons;
  const axX = profile.axes.x + 1;
  const axY = profile.axes.y + 1;

  const lines = [
    `section 'joystick' '${profile.label}'`,
    ` item 'analog' 'yes'`,
    ` item 'sensitivity' '5'`,
    ` item 'threshold' '5'`,
    ` list 'up' 'AX ${axY}-'`,
    ` list 'right' 'AX ${axX}+'`,
    ` list 'down' 'AX ${axY}+'`,
    ` list 'left' 'AX ${axX}-'`,
    ` list 'fire' '${btn(b.fire)}'`,
    ` list 'change fire' '${btn(b.altFire)}'`,
    ` list 'left sidekick' '${btn(b.leftShoulder)}'`,
    ` list 'right sidekick' '${btn(b.rightShoulder)}'`,
    ` list 'menu' '${btn(b.menu)}'`,
    ` list 'pause' '${btn(b.pause)}'`,
  ];
  return lines.join("\n");
}

/**
 * idTech 3 / ioquake3 — OpenArena, Unvanquished, Enemy Territory.
 *
 * Verified against a real OpenArena q3config.cfg, which carries
 * `seta in_joystick "0"` and `seta in_joystickThreshold`. Enabling a pad here
 * is a cvar flip plus the axis mapping; buttons bind as JOY1..JOYn, 1-indexed
 * against the Gamepad API's 0-indexed buttons.
 *
 * Deliberately additive. A q3config is rewritten wholesale by the engine on
 * exit, so appending our lines at the end lets the engine keep ownership of
 * the file and simply re-serialise what we set.
 */
function ioq3JoystickBlock(profile) {
  const joy = (i) => `JOY${i + 1}`;
  const b = profile.buttons;
  return [
    `seta in_joystick "1"`,
    `seta in_joystickThreshold "0.15"`,
    // Left stick: forward/back on the vertical axis, strafe on the horizontal.
    `seta j_forward "-0.25"`,
    `seta j_side "0.25"`,
    `seta j_up "0"`,
    `seta j_pitch "0.022"`,
    `seta j_yaw "-0.022"`,
    `bind ${joy(b.fire)} "+attack"`,
    `bind ${joy(b.altFire)} "+moveup"`,
    `bind ${joy(b.leftShoulder)} "weapprev"`,
    `bind ${joy(b.rightShoulder)} "weapnext"`,
    `bind ${joy(b.menu)} "togglemenu"`,
    `bind ${joy(b.pause)} "+scores"`,
  ].join("\n");
}

/**
 * DarkPlaces — Xonotic.
 *
 * A different engine with a different vocabulary: `joy_enable` rather than
 * `in_joystick`, and axis mapping through `joy_axis*` rather than `j_*`.
 * Grouping it with the ioquake3 games because they are all "Quake-ish" would
 * have written cvars this engine silently ignores.
 */
function darkPlacesJoystickBlock(profile) {
  const joy = (i) => `JOY${i + 1}`;
  const b = profile.buttons;
  return [
    `seta joy_enable "1"`,
    `seta joy_detected "1"`,
    `seta joy_axisforward "1"`,
    `seta joy_axisside "0"`,
    `seta joy_sensitivityyaw "-2.5"`,
    `seta joy_sensitivitypitch "2"`,
    `bind ${joy(b.fire)} "+attack"`,
    `bind ${joy(b.altFire)} "+jump"`,
    `bind ${joy(b.leftShoulder)} "weapprev"`,
    `bind ${joy(b.rightShoulder)} "weapnext"`,
    `bind ${joy(b.menu)} "togglemenu"`,
  ].join("\n");
}

/**
 * Rewrite the body of one INI section, leaving every other section untouched.
 *
 * `mutate` is handed the section's lines and returns the replacement. Returns
 * null when the section is not there, which the callers treat as "this is not
 * the file we expected" rather than as a reason to create it.
 */
function editIniSection(text, section, mutate) {
  const lines = String(text).split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim().toLowerCase() === `[${section}]`.toLowerCase());
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^\[.+\]$/.test(lines[i].trim())) {
      end = i;
      break;
    }
  }
  const body = mutate(lines.slice(start + 1, end));
  return [...lines.slice(0, start + 1), ...body, ...lines.slice(end)].join("\n");
}

/*
 * DualSense sticks under this backend are 5/4, not the 4/3 written first.
 *
 * With 4/3 the pad worked but drove the wrong things: left stick up/down moved
 * the menu left and right, right stick left/right moved it up and down. Those
 * two symptoms say axis 4 is left-stick Y and axis 3 is right-stick X, and
 * against DualSense's DirectInput order (0=LX 1=LY 2=RX 3=RY 4=L2 5=R2) only
 * one arrangement puts both there: the OIS backend enumerating the axes
 * reversed, 0=R2 1=L2 2=RY 3=RX 4=LY 5=LX. That makes the left stick 5 and 4.
 *
 * Matching 4/3 here means an already-written config is treated as stale and
 * rewritten, so a player who hit the bug does not have to delete their prefs.
 */
function ysoccerHasDualSenseStickAxes(text) {
  const entries = String(text || "").match(/\{class:JoystickConfig,name:[^}]+\}/g) || [];
  const dualSenseEntries = entries.filter((entry) =>
    /name:(?:DualSense|PS5 Controller)/i.test(entry)
  );
  return dualSenseEntries.some((entry) =>
    /xAxis:5,\s*yAxis:4,\s*button1:1,\s*button2:2(?:,|\})/.test(entry)
  );
}

function iniKeyOf(line) {
  const m = /^\s*([^=\s]+)\s*=/.exec(line);
  return m ? m[1].toLowerCase() : null;
}

/**
 * GZDoom — Freedoom, and any other Doom IWAD we ship through the same port.
 *
 * The one case on the list where the engine's controller support is complete
 * but unusable out of the box: a pad is detected and nothing is bound to it,
 * so the player faces thirty keybinds before they can move. What is written is
 * a starting layout, not a preference — `use_joystick` in [GlobalSettings] and
 * the six bindings that make the game playable in [Doom.Bindings].
 *
 * Only bindings that are not already present are added, so a button the player
 * has already claimed keeps whatever they put on it.
 */
function gzDoomBindings(profile) {
  const joy = (i) => `Joy${i + 1}`;
  const b = profile.buttons;
  return [
    [joy(b.fire), "+attack"],
    [joy(b.altFire), "+use"],
    [joy(b.leftShoulder), "weapprev"],
    [joy(b.rightShoulder), "weapnext"],
    [joy(b.menu), "menu_main"],
    [joy(b.pause), "togglemap"],
  ];
}

const gzDoomEntry = {
  verified:
    "UNVERIFIED against a real install — use_joystick and the [Doom.Bindings] " +
    "section are GZDoom's documented ini layout, but no config has been read " +
    "here. Both guards below decline anything that is not already a GZDoom ini.",
  /**
   * GZDoom keeps its ini beside the exe only when a portable one was created;
   * otherwise it lives under the user profile, and which of the two locations
   * applies depends on the port's version.
   */
  resolve: (c) =>
    firstExisting([
      c.installDir && path.join(c.installDir, "gzdoom_portable.ini"),
      path.join(c.documents, "My Games", "GZDoom", "gzdoom.ini"),
      path.join(c.appData, "gzdoom", "gzdoom.ini"),
    ]),
  needsConfig(text) {
    return !/^\s*use_joystick\s*=\s*true\s*$/im.test(String(text || ""));
  },
  apply(text, profile) {
    const original = String(text ?? "");
    // A GZDoom ini always has this section. Anything without it is not one.
    if (!/^\[GlobalSettings\]$/m.test(original)) return null;

    const enabled = editIniSection(original, "GlobalSettings", (body) => [
      ...body.filter((l) => iniKeyOf(l) !== "use_joystick"),
      "use_joystick=true",
    ]);
    if (enabled == null) return null;

    /*
     * Bindings are optional. A config written before any IWAD was played has
     * no [Doom.Bindings] yet; turning the pad on is still worth doing, and the
     * engine writes its own binding section later.
     */
    const bound = editIniSection(enabled, "Doom.Bindings", (body) => {
      const taken = new Set(body.map(iniKeyOf).filter(Boolean));
      const additions = gzDoomBindings(profile)
        .filter(([key]) => !taken.has(key.toLowerCase()))
        .map(([key, action]) => `${key}=${action}`);
      return [...body, ...additions];
    });
    return `${(bound ?? enabled).replace(/\s*$/, "")}\n`;
  },
};

/**
 * Luanti (Minetest) — `minetest.conf`, one `key = value` per line.
 *
 * Joystick support is present but off, so this is a handful of settings rather
 * than a binding list: the engine derives movement and look from the sticks
 * once `enable_joysticks` is on and it knows the pad's layout.
 *
 * `joystick_type` is the engine's own vocabulary, not ours — `auto` lets it
 * pick, and naming `xbox` when we know that is what is plugged in saves it
 * guessing wrong on a pad that reports an unhelpful id.
 */
const LUANTI_KEYS = [
  "enable_joysticks",
  "joystick_id",
  "joystick_type",
  "joystick_deadzone",
  "joystick_frustum_sensitivity",
  "repeat_joystick_button_time",
];

function luantiJoystickBlock(profile) {
  return [
    "enable_joysticks = true",
    "joystick_id = 0",
    `joystick_type = ${profile.family === "xbox" ? "xbox" : "auto"}`,
    "joystick_deadzone = 2048",
    "joystick_frustum_sensitivity = 170",
    "repeat_joystick_button_time = 0.17",
  ].join("\n");
}

const luantiEntry = {
  verified:
    "UNVERIFIED against a real install — setting names are Luanti's documented " +
    "joystick settings. The format guard declines anything that is not already " +
    "a key = value config.",
  /**
   * The win64 zip is portable and writes beside the exe. The two profile paths
   * cover an install that was run from elsewhere, and the rename from Minetest
   * to Luanti, which changed the directory but not the file name.
   */
  resolve: (c) =>
    firstExisting([
      c.installDir && path.join(c.installDir, "minetest.conf"),
      path.join(c.appData, "Luanti", "minetest.conf"),
      path.join(c.appData, "Minetest", "minetest.conf"),
    ]),
  needsConfig(text) {
    return !/^\s*enable_joysticks\s*=\s*true\s*$/im.test(String(text || ""));
  },
  apply(text, profile) {
    const original = String(text ?? "");
    // At least one real setting line, or this is not a minetest.conf.
    if (!/^\s*[A-Za-z_][\w.]*\s*=/m.test(original)) return null;
    /*
     * Drop our own keys before appending rather than appending blindly. Luanti
     * takes the last value for a repeated key, so duplicates would work — but
     * they leave a config that reads as though two things disagree.
     */
    const cleaned = original
      .split(/\r?\n/)
      .filter((line) => {
        const m = /^\s*([A-Za-z_][\w.]*)\s*=/.exec(line);
        return !m || !LUANTI_KEYS.includes(m[1]);
      })
      .join("\n")
      .replace(/\s*$/, "");
    return `${cleaned}\n\n# PlayBound controller setup\n${luantiJoystickBlock(profile)}\n`;
  },
};

/**
 * Shared entry builder for the console-config engines.
 *
 * `enabledCvar` is what "already configured" means for that engine — if the
 * player has turned a pad on themselves, we leave the file alone.
 */
function consoleConfigEntry({ file, verified, enabledCvar, block }) {
  return {
    file,
    verified,
    needsConfig(text) {
      const s = String(text || "");
      // Already on. Their setting, their call.
      return !new RegExp(`seta\\s+${enabledCvar}\\s+"1"`).test(s);
    },
    apply(text, profile) {
      const original = String(text ?? "");
      /*
       * Only a file that looks like a real console config. An empty or
       * unfamiliar file is left alone rather than replaced with just our
       * lines, which would drop every other setting the engine had.
       */
      if (!/^(seta|bind|unbindall)\b/m.test(original)) return null;
      // Drop any previous disabled flag so the engine does not read both.
      const cleaned = original
        .split(/\r?\n/)
        .filter((line) => !new RegExp(`^seta\\s+${enabledCvar}\\s+"0"`).test(line))
        .join("\n")
        .replace(/\s*$/, "");
      return `${cleaned}\n\n// PlayBound controller setup\n${block(profile)}\n`;
    },
  };
}

/*
 * Every name this pad might answer to, most specific first.
 *
 * The renderer hands us a Web Gamepad id — "DualSense Wireless Controller
 * (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)" — while OIS reports a
 * DirectInput name, which is the product name Windows keeps under
 * MediaProperties\...\Joystick\OEM ("DualSense Wireless Controller") or,
 * for a pad with no OEM entry, the generic device name. Since the game
 * matches on exact equality, write all of them.
 */
function joystickNamesFor(profile) {
  const raw = String(profile?.rawId || "").trim();
  const names = [];
  if (raw) {
    names.push(raw);
    // Strip the Web Gamepad API's " (STANDARD GAMEPAD Vendor: … Product: …)"
    // suffix to leave the product name DirectInput reports.
    const trimmed = raw.replace(/\s*\((?:STANDARD GAMEPAD\s*)?Vendor:.*$/i, "").trim();
    if (trimmed && trimmed !== raw) names.push(trimmed);
  }
  // What Windows calls a pad with no vendor driver, and what OIS then reports.
  names.push("HID-compliant game controller");
  return names.filter(Boolean);
}

const rvglEntry = {
  verified: "VERIFIED against RVGL original — defaults Controller1 to Joystick 0 and standard gamepad button layout.",
  resolve: (c) => {
    if (!c.installDir) return null;
    const rvglIniPath = path.join(c.installDir, "profiles", "rvgl.ini");
    let profileName = "player";
    try {
      if (fs.existsSync(rvglIniPath)) {
        const text = fs.readFileSync(rvglIniPath, "utf8");
        const m = /^\s*DefaultProfile\s*=\s*"([^"]+)"/im.exec(text);
        if (m && m[1]) profileName = m[1];
      }
    } catch {
      /* ignore */
    }
    return firstExisting([
      path.join(c.installDir, "profiles", profileName, "profile.ini"),
      path.join(c.installDir, "profiles", "player", "profile.ini"),
    ]);
  },
  needsConfig(text) {
    const m = /^\s*Joystick\s*=\s*(-?\d+)/im.exec(String(text || ""));
    if (!m) return true;
    return Number(m[1]) < 0;
  },
  apply(text, profile) {
    const original = String(text || "");
    if (!/^\[Controller1\]/im.test(original)) return null;
    return editIniSection(original, "Controller1", () => [
      "Joystick = 0",
      "ForceFeedback = 0",
      "NonLinearSteering = 1",
      "SteeringDeadzone = 10",
      "SteeringRange = 90",
      "ButtonOpacity = 50",
      "KeyLeft = 0x01ff000d",
      "KeyRight = 0x01ff000e",
      "KeyFwd = 0x01ff0000",
      "KeyBack = 0x01ff0002",
      "KeyFire = 0x01ff0001",
      "KeyReset = 0x01ff0003",
      "KeyReposition = 0x01ff0004",
      "KeyHonka = 0x01ff0005",
      "KeyChangeCamera = 0x01ff0006",
      "KeyRearView = 0x01ff0007",
      "KeyPause = 0x01ff0008",
    ]);
  },
};

/*
 * Visual Pinball X pad layout, in VPX's own button numbers (DirectInput
 * button index + 1). An Xbox pad, real or a PlayBound virtual one, reads
 * A B X Y LB RB Back Start LS RS as 1-10 on both of VPX's input paths. A
 * PlayStation pad under DirectInput reads Square Cross Circle Triangle L1 R1
 * L2 R2 Share Options instead. Shoulders flip, the bottom face button plunges,
 * Start starts and Back/Share adds a coin; X nudges the table. Pulling the
 * right stick down retracts the analog plunger, then releasing it launches.
 *
 * Cabinet nudge axes stay off. VPX axis 5 is the right-stick Y axis for
 * XInput-style pads; the old axis 3 points at a trigger on those devices.
 */
const VPX_PAD_BUTTONS = {
  xbox: {
    JoyLFlipKey: 5, JoyRFlipKey: 6, JoyPlungerKey: 1, JoyStartGameKey: 8, JoyAddCreditKey: 7,
    JoyRMagnaSave: 2, JoyCTiltKey: 3, JoyLTiltKey: 9, JoyRTiltKey: 10,
    PlungerAxis: 5, LRAxis: 0, UDAxis: 0,
  },
  dualshock4: {
    JoyLFlipKey: 5, JoyRFlipKey: 6, JoyPlungerKey: 2, JoyStartGameKey: 10, JoyAddCreditKey: 9,
    JoyLMagnaSave: 1, JoyCTiltKey: 2,
    PlungerAxis: 5, LRAxis: 0, UDAxis: 0,
  },
};
VPX_PAD_BUTTONS.dualsense = VPX_PAD_BUTTONS.dualshock4;

/** The text of VPX's [Player] section, up to the next section header, or null. */
function vpxPlayerSection(text) {
  const m = /^\[Player\][^\n]*\n[\s\S]*?(?=^\[|(?![\s\S]))/m.exec(text);
  return m ? m[0] : null;
}

/** A [Player] value, trimmed; "" when the key is blank or absent. */
function vpxValue(section, key) {
  const m = new RegExp(`^${key}[ \\t]*=[ \\t]*(.*?)[ \\t]*\\r?$`, "m").exec(section);
  return m ? m[1] : "";
}

const GAMES = {
  /**
   * OpenBOR binary Saves/*.cfg — P1 ships on keyboard until Options remap.
   * DualSense capture from a real TMNT session; Xbox uses a sibling template.
   */
  "tmnt-rescue-palooza": {
    binary: true,
    verified:
      "read from C:\\Games\\tmnt-rescue-palooza after DualSense remap — P1 keys at 0x34",
    resolve({ installDir }) {
      if (!installDir) return null;
      return firstExisting([
        path.join(installDir, "Saves", "TMNT_RP_1_1_5.cfg"),
        path.join(installDir, "TMNT Rescue-Palooza 1.15", "Saves", "TMNT_RP_1_1_5.cfg"),
      ]);
    },
    needsConfig(buf) {
      return (
        isOpenBorCfg(buf) &&
        (p1StillKeyboard(buf) ||
          playersShareJoyPort(buf) ||
          p1HasBrokenDualSenseSpecial(buf) ||
          p1HasDualSenseHatOnXbox(buf) ||
          p1HasOldDualSenseTemplate(buf))
      );
    },
    apply(buf, profile) {
      return applyOpenBorP1Keys(buf, profile);
    },
  },
  "re-volt-rvgl": rvglEntry,
  "rvgl-original": rvglEntry,
  "rvgl-online": rvglEntry,
  revolt: rvglEntry,
  rvgl: rvglEntry,
  openarena: consoleConfigEntry({
    file: path.join("baseoa", "q3config.cfg"),
    verified: "read from a real OpenArena install — seta in_joystick / in_joystickThreshold",
    enabledCvar: "in_joystick",
    block: ioq3JoystickBlock,
  }),
  unvanquished: consoleConfigEntry({
    file: path.join("config", "autogen.cfg"),
    verified:
      "UNVERIFIED — Daemon is an ioquake3 fork and should share in_joystick, " +
      "but no real config has been read. The format guard declines anything " +
      "that does not already look like a console config.",
    enabledCvar: "in_joystick",
    block: ioq3JoystickBlock,
  }),
  "wolfenstein-enemy-territory": consoleConfigEntry({
    file: path.join("etmain", "etconfig.cfg"),
    verified:
      "UNVERIFIED — id Tech 3 variant, expected to share in_joystick. No real " +
      "config read yet.",
    enabledCvar: "in_joystick",
    block: ioq3JoystickBlock,
  }),
  xonotic: consoleConfigEntry({
    file: path.join("data", "config.cfg"),
    verified:
      "UNVERIFIED — DarkPlaces, so joy_enable rather than in_joystick. Kept " +
      "separate from the ioquake3 games because their cvars do not apply here.",
    enabledCvar: "joy_enable",
    block: darkPlacesJoystickBlock,
  }),
  freedoom: gzDoomEntry,
  luanti: luantiEntry,
  opentyrian: {
    /** Relative to the install directory. */
    file: "opentyrian.cfg",
    verified:
      "read from a real install after configuring a DualSense by hand — the " +
      "joystick section is keyed on the pad's display name",
    /**
     * True when the file has no joystick section at all. A section that is
     * already there was put there by the game, which means the player has
     * configured something and we leave it alone.
     */
    needsConfig(text) {
      return !/^section 'joystick'/m.test(String(text || ""));
    },
    apply(text, profile) {
      const original = String(text ?? "");
      // Only a file we recognise. Anything else is left untouched.
      if (!/^section 'video'/m.test(original) && original.trim() !== "") return null;
      const block = openTyrianJoystickBlock(profile);
      const trimmed = original.replace(/\s*$/, "");
      return trimmed ? `${trimmed}\n\n${block}\n` : `${block}\n`;
    },
  },
  "opentyrian-2000": {
    file: "opentyrian.cfg",
    verified: "OpenTyrian 2000 alias to opentyrian controller config",
    needsConfig(text) {
      return !/^section 'joystick'/m.test(String(text || ""));
    },
    apply(text, profile) {
      const original = String(text ?? "");
      if (!/^section 'video'/m.test(original) && original.trim() !== "") return null;
      const block = openTyrianJoystickBlock(profile);
      const trimmed = original.replace(/\s*$/, "");
      return trimmed ? `${trimmed}\n\n${block}\n` : `${block}\n`;
    },
  },
  /**
   * FlightGear — `fgfsrc`, a list of the same options you would pass on the
   * command line, one per line.
   *
   * The file matters. This entry used to resolve `fgfs.ini` or an
   * `autosaved.xml`, neither of which is a name FlightGear uses: the options
   * file is `fgfsrc` and the saved-property file is `autosave_<major>_<minor>.xml`.
   * It was inert because nothing matched — but it appended `--prop:` lines with
   * no format check, so the day a name did match it would have written
   * command-line syntax into the middle of an XML document and taken the
   * player's saved settings with it.
   *
   * FlightGear already ships bindings for most sticks under Input/Joysticks and
   * binds a recognised one on sight, so the useful pre-launch action is making
   * sure the subsystem is on and the first stick is enabled rather than
   * inventing axis mappings that would override a better profile.
   */
  flightgear: {
    verified:
      "UNVERIFIED against a real install — fgfsrc is FlightGear's documented " +
      "options file and takes the same --prop: switches as the command line. " +
      "The guard below declines anything that is not already one.",
    resolve: (c) =>
      firstExisting([
        path.join(c.appData, "flightgear.org", "fgfsrc"),
        c.installDir && path.join(c.installDir, "fgfsrc"),
        c.installDir && path.join(c.installDir, "system.fgfsrc"),
      ]),
    needsConfig(text) {
      return !/^\s*--prop:\/input\/joysticks\/js\[0\]\/enabled=true\s*$/im.test(String(text || ""));
    },
    apply(text, profile) {
      const original = String(text ?? "");
      /*
       * Every meaningful line in an fgfsrc is an option or a comment. Anything
       * else — XML, an ini section header — means we resolved the wrong file,
       * and appending to it would break whatever it actually is.
       */
      const meaningful = original
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith("#"));
      if (meaningful.some((l) => !l.startsWith("--"))) return null;

      const stick = profile.deviceType === "flightstick";
      const lines = [
        "--prop:/input/joysticks/js[0]/enabled=true",
        // Only for a pad. A real stick has an axis layout of its own and
        // FlightGear's shipped profile for it is better than anything here.
        ...(stick ? [] : ["--prop:/input/joysticks/js[0]/axis[0]/binding/command=property-scale"]),
      ];
      const trimmed = original.replace(/\s*$/, "");
      const block = `# PlayBound ${stick ? "flightstick" : "controller"} setup — ${profile.label}\n${lines.join("\n")}\n`;
      return trimmed ? `${trimmed}\n\n${block}` : block;
    },
  },
  /**
   * OpenMW — Morrowind's engine reimplementation. `settings.cfg` is ini-shaped
   * with an `[Input]` section.
   *
   * Controller support is complete and off: OpenMW ships a full gamepad layout
   * behind `enable controller`, so this is a flag flip rather than a binding
   * list. It writes into the user config, which OpenMW layers over its
   * defaults, so nothing shipped with the game is overwritten.
   */
  morrowind: {
    verified:
      "UNVERIFIED against a real install — 'enable controller' is OpenMW's " +
      "documented [Input] setting. The guard declines anything that is not " +
      "already an ini with that section.",
    resolve: (c) =>
      firstExisting([
        path.join(c.documents, "My Games", "OpenMW", "settings.cfg"),
        c.installDir && path.join(c.installDir, "settings.cfg"),
        path.join(c.appData, "openmw", "settings.cfg"),
      ]),
    needsConfig(text) {
      return !/^\s*enable controller\s*=\s*true\s*$/im.test(String(text || ""));
    },
    apply(text, profile) {
      const original = String(text ?? "");
      // An OpenMW settings.cfg is ini sections; anything else is the wrong file.
      if (!/^\[[A-Za-z ]+\]$/m.test(original)) return null;

      const body = (lines) => [
        ...lines.filter((l) => !/^\s*enable controller\s*=/i.test(l)),
        "enable controller = true",
        // A stick's axes are nothing like a pad's, and OpenMW has no profile
        // for one — enabling it without a layout is the honest half.
        ...(profile.deviceType === "flightstick" ? [] : ["joystick dead zone = 0.15"]),
      ];
      const edited = editIniSection(original, "Input", (lines) =>
        body(lines.filter((l) => !/^\s*joystick dead zone\s*=/i.test(l)))
      );
      if (edited != null) return `${edited.replace(/\s*$/, "")}\n`;

      // No [Input] section yet: append one rather than declining, since the
      // file is recognisably OpenMW's and a missing section is normal.
      const trimmed = original.replace(/\s*$/, "");
      return `${trimmed}\n\n[Input]\n${body([]).join("\n")}\n`;
    },
  },

  /**
   * Teeworlds / DDNet — settings07.cfg or settings_ddnet.cfg under APPDATA.
   *
   * Modern Teeworlds runs via the DDNet engine using `inp_controller_enable 1`
   * (along with stick axis mappings `inp_controller_x 2` and `inp_controller_y 3`),
   * while classic Teeworlds 0.7 uses `joystick_enable 1` / `joystick_absolute 1`.
   * Also binds essential gameplay buttons (jump, hook, fire, left, right, prev/next weapon)
   * if no joystick/joy_axis bindings exist.
   */
  teeworlds: {
    verified:
      "VERIFIED against live DDNet install — inp_controller_enable and controller binds " +
      "match user-tested layout (joystick0 jump, joystick9 hook, joystick10 fire, joystick13 left, " +
      "joystick14 right, joy_axis4/5 weapon cycling).",
    resolve: (c) =>
      firstExisting([
        // Modern DDNet paths (Windows, Linux, macOS, installDir)
        path.join(c.appData, "DDNet", "settings_ddnet.cfg"),
        path.join(c.appData, "ddnet", "settings_ddnet.cfg"),
        path.join(c.home, ".ddnet", "settings_ddnet.cfg"),
        path.join(c.home, ".local", "share", "ddnet", "settings_ddnet.cfg"),
        path.join(c.home, "Library", "Application Support", "DDNet", "settings_ddnet.cfg"),
        c.installDir && path.join(c.installDir, "settings_ddnet.cfg"),
        // Classic Teeworlds paths
        path.join(c.appData, "Teeworlds", "settings07.cfg"),
        path.join(c.appData, "teeworlds", "settings07.cfg"),
        path.join(c.appData, "Teeworlds", "settings.cfg"),
        path.join(c.home, ".teeworlds", "settings07.cfg"),
        path.join(c.home, ".local", "share", "teeworlds", "settings07.cfg"),
        path.join(c.home, "Library", "Application Support", "Teeworlds", "settings07.cfg"),
        c.installDir && path.join(c.installDir, "settings07.cfg"),
      ]),
    needsConfig(text) {
      const s = String(text || "");
      const hasJoyOn = /^\s*(joystick_enable|inp_controller_enable)\s+1\s*$/im.test(s);
      const hasJoyBinds = /^\s*bind\s+(joystick\d+|joy_axis)/im.test(s);
      return !hasJoyOn || !hasJoyBinds;
    },
    apply(text) {
      const original = String(text ?? "");
      // A real settings cfg is line-based console commands, not an ini or xml.
      if (original && !/^\s*(bind|joystick_|inp_|player_|gfx_|snd_|cl_)/im.test(original)) {
        return null;
      }

      const lines = original.length ? original.replace(/\r\n/g, "\n").split("\n") : [];
      const out = [];
      let sawAbsolute = false;
      let hasJoyBinds = false;

      for (const line of lines) {
        if (/^\s*(joystick_enable|inp_controller_enable|inp_controller_x|inp_controller_y)\s+/i.test(line)) {
          continue;
        }
        if (/^\s*joystick_absolute\s+/i.test(line)) {
          sawAbsolute = true;
          out.push(line);
          continue;
        }
        if (/^\s*bind\s+(joystick\d+|joy_axis)/i.test(line)) {
          hasJoyBinds = true;
        }
        out.push(line);
      }

      // Enable both modern DDNet and classic Teeworlds controller subsystems
      out.push("inp_controller_enable 1");
      out.push("inp_controller_x 2");
      out.push("inp_controller_y 3");
      out.push("joystick_enable 1");
      if (!sawAbsolute) out.push("joystick_absolute 1");

      // If user has not bound any joystick keys yet, seed the default layout
      if (!hasJoyBinds) {
        out.push('bind joystick0 "+jump"');
        out.push('bind joystick9 "+hook"');
        out.push('bind joystick10 "+fire"');
        out.push('bind joystick13 "+left"');
        out.push('bind joystick14 "+right"');
        out.push('bind joy_axis4_left "+prevweapon"');
        out.push('bind joy_axis5_left "+nextweapon"');
      }

      return `${out.join("\n").replace(/\s*$/, "")}\n`;
    },
  },

  /**
   * Daggerfall Unity — `settings.ini`, ini-shaped, with controller options in
   * `[Controls]`.
   *
   * The engine reads a joystick when told to and ships sensible axis defaults,
   * so this enables it and leaves the mapping alone.
   */
  daggerfall: {
    /*
     * Unity's legacy input reads every joystick, a DualSense included, through
     * DirectInput. Bridging a DualSense to a virtual Xbox pad therefore gave
     * DFU two pads, and its DualSense layout binds CameraHorizontal to joystick
     * axis 3: the right stick on the DualSense, but both triggers on the
     * virtual Xbox pad, so the triggers turned the view. No bridge for DFU.
     * Scoped to that edition: the official release runs in DOSBox, and DFO
     * Online has not been checked.
     */
    readsDirectInputEditions: ["daggerfall-unity"],
    verified:
      "UNVERIFIED against a real install — [Controls] and the Joystick* keys " +
      "are Daggerfall Unity's documented settings.ini options. The guard " +
      "declines anything that is not already that ini.",
    resolve: (c) =>
      firstExisting([
        c.installDir && path.join(c.installDir, "settings.ini"),
        path.join(c.documents, "My Games", "Daggerfall Unity", "settings.ini"),
        path.join(c.appData, "Daggerfall Unity", "settings.ini"),
        // Where DFU actually keeps it: Unity's persistentDataPath.
        path.join(c.home, "AppData", "LocalLow", "Daggerfall Workshop", "Daggerfall Unity", "settings.ini"),
      ]),
    needsConfig(text) {
      return !/^\s*JoystickCursorSensitivity\s*=/im.test(String(text || ""));
    },
    apply(text, profile) {
      const original = String(text ?? "");
      // Daggerfall Unity's ini always carries this section.
      if (!/^\[Controls\]$/m.test(original)) return null;

      const keys = [
        ["EnableController", "True"],
        ["JoystickCursorSensitivity", "1.0"],
        ["JoystickMovementThreshold", "0.15"],
        ["JoystickLookSensitivity", profile.deviceType === "flightstick" ? "0.6" : "1.0"],
      ];
      const edited = editIniSection(original, "Controls", (lines) => {
        const taken = new Set(keys.map(([k]) => k.toLowerCase()));
        return [
          ...lines.filter((l) => !taken.has(String(iniKeyOf(l)))),
          ...keys.map(([k, v]) => `${k} = ${v}`),
        ];
      });
      if (edited == null) return null;
      return `${edited.replace(/\s*$/, "")}\n`;
    },
  },

  "visual-pinball-x": {
    /*
     * VPX keeps one settings file per user: %APPDATA%\VPinballX\VPinballX.ini
     * on Windows, ~/.vpinball/VPinballX.ini elsewhere (VPinball::GetMyPrefPath
     * in 10.8.0). It is copied from assets\Default_VPinballX.ini on first run,
     * so it exists only after VPX has been opened once; we never invent it.
     */
    resolve: (c) =>
      firstExisting([
        path.join(c.appData, "VPinballX", "VPinballX.ini"),
        path.join(c.home, ".vpinball", "VPinballX.ini"),
      ]),
    verified:
      "read from a real %APPDATA%\\VPinballX\\VPinballX.ini (10.8.0, CRLF, `Key = value` with blanks meaning default); " +
      "button numbers from pininput.cpp, where DirectInput button k fires Joy(k + 1) and the XInput path maps A..RS to buttons 0..9",
    needsConfig(text, profile) {
      const player = vpxPlayerSection(String(text || ""));
      const buttons = VPX_PAD_BUTTONS[profile?.family] || (profile?.family === "generic" ? VPX_PAD_BUTTONS.xbox : null);
      return Boolean(player && buttons && Object.keys(buttons).some((key) =>
        new RegExp(`^${key}[ \\t]*=`, "m").test(player) && !vpxValue(player, key)
      ));
    },
    apply(text, profile) {
      const original = String(text ?? "");
      const player = vpxPlayerSection(original);
      if (!player || !/^JoyLFlipKey\s*=/m.test(player)) return null;
      const buttons = VPX_PAD_BUTTONS[profile?.family] || (profile?.deviceType === "gamepad" && profile?.family === "generic" ? VPX_PAD_BUTTONS.xbox : null);
      if (!buttons) return null;
      let next = player;
      for (const [key, value] of Object.entries(buttons)) {
        // Only fill blanks: a key someone set by hand stays theirs.
        next = next.replace(new RegExp(`^(${key}[ \\t]*=)[ \\t]*(\\r?)$`, "m"), `$1 ${value}$2`);
      }
      return next === player ? null : original.replace(player, next);
    },
  },
  naev: {
    resolve: (c) =>
      firstExisting([
        c.installDir && path.join(c.installDir, "conf.lua"),
        path.join(c.appData, "naev", "conf.lua"),
        path.join(c.home, ".config", "naev", "conf.lua"),
      ]),
    verified: "Naev Lua joystick and controller auto-configuration.",
    needsConfig(text) {
      return !/joystick\s*=\s*\{[^}]*enable\s*=\s*true/m.test(String(text || ""));
    },
    apply(text, profile) {
      const original = String(text ?? "");
      if (!/--|naev|function|conf/i.test(original) && original.trim() !== "") return null;
      const joyName = profile.label || "Controller";
      const block = `-- PlayBound controller & flightstick setup\njoystick = {\n   enable = true,\n   name = "${joyName}",\n   deadzone = 0.15,\n}\n`;
      const trimmed = original.replace(/\s*$/, "");
      return trimmed ? `${trimmed}\n\n${block}` : block;
    },
  },
  "trigger-rally": {
    resolve: (c) =>
      firstExisting([
        c.installDir && path.join(c.installDir, "trigger.xml"),
        path.join(c.appData, "trigger-rally", "trigger.xml"),
        path.join(c.localAppData, "trigger-rally", "trigger.xml"),
      ]),
    verified: "Trigger Rally XML joystick/gamepad auto-configuration.",
    needsConfig(text) {
      return !/<joystick[^>]*enable="yes"/i.test(String(text || ""));
    },
    apply(text, profile) {
      const original = String(text ?? "");
      if (!/<trigger|<config|\?xml/i.test(original) && original.trim() !== "") return null;
      const block = ` <!-- PlayBound auto-controller / flightstick setup -->\n <joystick enable="yes" deadzone="0.15">\n  <axis name="steer" index="0" />\n  <axis name="throttle" index="1" />\n </joystick>`;
      if (original.includes("</trigger>")) {
        return original.replace("</trigger>", `${block}\n</trigger>`);
      }
      const trimmed = original.replace(/\s*$/, "");
      return trimmed ? `${trimmed}\n\n${block}\n` : `<trigger>\n${block}\n</trigger>\n`;
    },
  },
  /**
   * Privateer Gemini Gold — Vega Strike's `vegastrike.config`, which is XML.
   *
   * What was here before wrote an ini block:
   *
   *     [joystick]
   *     joy_enabled = true
   *
   * and appended it past `</vegaconfig>`. Neither key exists in Vega Strike,
   * and content after the root element is not well-formed XML. Worse, the
   * guard looked for `joy_enabled = true` — a string the engine never writes —
   * so the config was judged unconfigured on every launch and another copy of
   * the block was appended each time.
   *
   * The engine's real switch is `force_use_of_joystick` in the joystick
   * section, and the bindings themselves already ship in the file: buttons,
   * hat switch and the x/y/z axes, inside a vssetup block that `#set Joystick`
   * selects. So this flips the one variable that matters and edits nothing
   * else — no appending, and it declines any file that is not recognisably
   * this config.
   */
  "privateer-gemini-gold": {
    resolve: (c) =>
      firstExisting([
        c.installDir && path.join(c.installDir, "vegastrike.config"),
        c.installDir && path.join(c.installDir, "geminigold.config"),
      ]),
    verified:
      "Read against a real Privateer Gemini Gold install: <vegaconfig> XML " +
      "with force_use_of_joystick in <section name=\"joystick\">, and the " +
      "joystick binds and axes already present in the shipped file.",
    /*
     * The engine predates gamepads: its axes are named for a flightstick's x,
     * y and z, and a pad's third axis is whatever its driver puts there. If a
     * stick behaves oddly after this, the axis numbers in the <axis> lines are
     * the thing to adjust, not this switch.
     */
    padLimitation:
      "Built for flightsticks; a gamepad's third axis may need its <axis> line adjusted by hand.",
    needsConfig(text) {
      const s = String(text || "");
      // Only speak for the file we recognise; anything else is left alone.
      if (!/<vegaconfig/i.test(s) || !/force_use_of_joystick/i.test(s)) return false;
      return !/<var\s+name="force_use_of_joystick"\s+value="true"/i.test(s);
    },
    apply(text) {
      const original = String(text ?? "");
      if (!/<vegaconfig/i.test(original) || !/<\/vegaconfig>/i.test(original)) return null;
      if (!/force_use_of_joystick/i.test(original)) return null;
      const edited = original.replace(
        /(<var\s+name="force_use_of_joystick"\s+value=")false(")/gi,
        "$1true$2"
      );
      // Nothing to change is not the same as a successful write.
      return edited === original ? null : edited;
    },
  },

  ysoccer: {
    resolve: (c) => {
      const homePrefs = path.join(c.home || os.homedir(), ".prefs", "YSoccer19");
      const installPrefs = c.installDir && path.join(c.installDir, ".prefs", "YSoccer19");
      return firstExisting([homePrefs, installPrefs]) || homePrefs;
    },
    verified: "YSoccer libGDX XML preferences JoystickConfig auto-configuration.",
    /*
     * The D-pad cannot be made to work, and no config here will change that.
     *
     * com.ygames.ysoccer.framework.Joystick reads getAxis(xAxis),
     * getAxis(yAxis), getButton(button1) and getButton(button2) — and nothing
     * else. It contains no reference to getPov or PovDirection, while the OIS
     * backend it runs on exposes the D-pad only as a POV. So the game never
     * reads it, in menus or in a match. Players use the left stick.
     *
     * Recorded here because the prefs file gives no hint of it: a config can be
     * perfectly correct and the D-pad will still do nothing.
     */
    padLimitation: "D-pad is not read by this game; the left stick moves menus and players.",
    needsConfig(text, profile) {
      const s = String(text || "");
      if (!s.includes("<properties>") || !s.includes("joystickConfigs")) return true;
      if (!profile) return !s.includes("GC101") || !s.includes("DualSense") || !s.includes("Xbox");
      if (profile.family === "dualsense" && !/DualSense/i.test(s)) return true;
      if (profile.family === "xbox" && !/Xbox|GC101/i.test(s)) return true;
      if (profile.family === "dualshock4" && !/DualShock|PS4/i.test(s)) return true;
      if (profile.rawId && !s.includes(profile.rawId)) return true;
      // This build uses OIS/DirectInput, not the browser's standardized axis
      // order. The old 0/1 DualSense profile has working buttons but no stick.
      if (profile.family === "dualsense" && !ysoccerHasDualSenseStickAxes(s)) return true;
      return false;
    },
    apply(text, profile) {
      const original = String(text ?? "");
      const isDualSense = profile?.family === "dualsense" || /dualsense|ps5|0ce6/i.test(profile?.rawId || "");

      const configs = [
        `{class:JoystickConfig,name:Controller (GC101 1.03),xAxis:0,yAxis:1,button1:0,button2:1}`,
        `{class:JoystickConfig,name:Controller (XBOX 360 For Windows),xAxis:0,yAxis:1,button1:0,button2:1}`,
        `{class:JoystickConfig,name:Controller (Xbox 360 Wireless Receiver for Windows),xAxis:0,yAxis:1,button1:0,button2:1}`,
        `{class:JoystickConfig,name:Controller (Xbox One For Windows),xAxis:0,yAxis:1,button1:0,button2:1}`,
        `{class:JoystickConfig,name:Xbox 360 Controller,xAxis:0,yAxis:1,button1:0,button2:1}`,
        `{class:JoystickConfig,name:Xbox 360 Controller (XInput CONTROLLER),xAxis:0,yAxis:1,button1:0,button2:1}`,
        `{class:JoystickConfig,name:Xbox One Controller,xAxis:0,yAxis:1,button1:0,button2:1}`,
        `{class:JoystickConfig,name:XInput Controller,xAxis:0,yAxis:1,button1:0,button2:1}`,
        `{class:JoystickConfig,name:Xbox Controller,xAxis:0,yAxis:1,button1:0,button2:1}`,
        `{class:JoystickConfig,name:DualSense Wireless Controller,xAxis:5,yAxis:4,button1:1,button2:2}`,
        `{class:JoystickConfig,name:Wireless Controller,xAxis:0,yAxis:1,button1:0,button2:1}`,
        `{class:JoystickConfig,name:PS5 Controller,xAxis:5,yAxis:4,button1:1,button2:2}`,
        `{class:JoystickConfig,name:PS4 Controller,xAxis:0,yAxis:1,button1:0,button2:1}`,
        `{class:JoystickConfig,name:Wireless Gamepad,xAxis:0,yAxis:1,button1:0,button2:1}`,
        `{class:JoystickConfig,name:HID-compliant game controller,xAxis:0,yAxis:1,button1:0,button2:1}`,
      ];

      /*
       * One layout for every pad, because that is what the game sees.
       *
       * YSoccer 19 bundles gdx-controllers 1.x on its OIS backend — the jar
       * carries com.badlogic.gdx.controllers.desktop.OisControllers — so this
       * is DirectInput, not SDL as an earlier comment here claimed. Its axis
       * order is device-specific: DualSense uses 5/4 for the left stick while
       * Xbox-compatible pads use the mappings below.
     *
     * Face buttons follow the same split. DirectInput enumerates a PlayStation
     * pad Square 0, Cross 1, Circle 2, Triangle 3, so 0/1 put confirm on Square
     * and back on Cross — playable, but not what the buttons say. 1/2 is Cross
     * to confirm and Circle to go back. Xbox pads keep 0/1, where A and B
     * already sit.
       *
       * The names matter more than the axes. GLGame.reloadInputDevices does:
       *
       *   cfg = settings.getJoystickConfigByName(controller.getName());
       *   if (cfg != null) inputDevices.add(new Joystick(controller, cfg, n));
       *
       * and getJoystickConfigByName is a String.equals scan. A pad whose name
       * matches nothing is not added to inputDevices at all — so it drives
       * neither menus nor matches, and the prefs file still looks configured.
       * Hence a name per plausible spelling rather than one: an entry that
       * never matches costs nothing, and a missing one costs the whole pad.
       */
      for (const name of joystickNamesFor(profile)) {
        if (!configs.some((c) => c.includes(`name:${name},`))) {
          const xAxis = isDualSense ? 5 : 0;
          const yAxis = isDualSense ? 4 : 1;
          const b1 = isDualSense ? 1 : 0;
          const b2 = isDualSense ? 2 : 1;
          configs.unshift(`{class:JoystickConfig,name:${name},xAxis:${xAxis},yAxis:${yAxis},button1:${b1},button2:${b2}}`);
        }
      }

      const entryXml = `<entry key="joystickConfigs">[${configs.join(",")}]</entry>`;

      if (original.includes('<entry key="joystickConfigs">')) {
        return original.replace(/<entry key="joystickConfigs">[\s\S]*?<\/entry>/, entryXml);
      } else if (original.includes("</properties>")) {
        return original.replace("</properties>", `${entryXml}\n</properties>`);
      } else {
        return `<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n<!DOCTYPE properties SYSTEM "http://java.sun.com/dtd/properties.dtd">\n<properties>\n${entryXml}\n</properties>\n`;
      }
    },
  },
};

// Teeworlds runs modern DDNet edition under edition/game slug ddnet
GAMES.ddnet = GAMES.teeworlds;

/**
 * Games that take a pad as-is, and why no writer exists for them.
 *
 * Recorded rather than left out, because silence here is indistinguishable
 * from an oversight: the next person to ask "what about SuperTuxKart?" should
 * find the answer instead of assuming it was missed.
 *
 * The distinction that matters is `native` versus `unwritable`. A native game
 * binds a pad itself on first sight, so writing one would replace working
 * defaults with our guesses — strictly worse. An unwritable game would benefit
 * from a profile but keeps its settings somewhere we cannot safely edit.
 */
const NO_CONFIG_NEEDED = {
  "resident-evil": {
    kind: "native",
    note: "The current GOG PC release includes modern-controller support and hotplugging. Use its native bindings; SHATTERED and Bio-Crisis have their own control settings, which PlayBound does not overwrite. Source: https://www.gog.com/en/game/resident_evil",
  },
  librecorsa: {
    kind: "native",
    note: "The official app and browser use Gamepad API bindings for Xbox and PlayStation controllers; wheels and DualSense enhancements use WebHID. Configure devices under Controls > Controller. Do not layer a keyboard-mouse profile over native input. Source: https://docs.librecorsa.org/playing/controls/",
  },
  "the-legend-of-zelda-mystery-of-solarus-dx": {
    kind: "native",
    note: "Solarus provides native gamepad input; use the quest's controls menu to adjust bindings. The bundled 2.1 runtime retains compatibility with this 1.6 quest. Source: https://docs.solarus-games.org/tutorials/migration/from-v1-6-to-v2-0/",
  },
  bombanana: {
    kind: "native",
    note: "The developer declares full Xbox/PlayStation support using Steam Input. Preserve the game's Steam Input layout; no keyboard emulation is needed. Source: https://store.steampowered.com/app/4656000/",
  },
  ballisticng: {
    kind: "native",
    note: "Native controller input with device assignment in Input Options > Devices. Assign a separate device for player two before split-screen. Preserve the player's native bindings. Source: https://neognosis.games/2025/05/01/ballisticng-1-4-is-now-released/",
  },
  "bang-average-football": {
    kind: "native",
    note: "Native gamepad support for shared-screen matches of up to four players. Couch-stream guests arrive as separate virtual gamepads. Source: https://store.steampowered.com/app/2393770/",
  },
  "blastlane-racers": {
    kind: "native",
    note: "Use the game's native controller settings and Blastlane Academy tutorial. Reset is View/Back on Xbox or Share/Create on PlayStation; there is no handbrake/drift button. Source: https://steamcommunity.com/app/4398020/discussions/0/806848332664157088/",
  },
  ironwolf: {
    kind: "native",
    note: "Ionized Studios confirms full Xbox and PlayStation controller support in the free non-VR edition, with device-specific glyphs. Preserve native input rather than applying VR or keyboard-emulation bindings. Source: https://store.steampowered.com/oldnews/?appgroupname=IronWolf+VR&appids=552080&feed=steam_community_announcements&headlines=0&l=french",
  },
  "alien-swarm": {
    kind: "native",
    note:
      "Alien Swarm features partial controller support requiring console commands (such as exec 360controller) or Steam settings, whereas its community continuation, Alien Swarm: Reactive Drop, features official full controller support.",
  },
  "alien-swarm-reactive-drop": {
    kind: "native",
    note:
      "Steam Input handles the pad. The install ships steam_input/steam_input_manifest.vdf " +
      "and steam_input/steam_deck.vdf — the game's own binding definitions — and Steam lists " +
      "it as Full controller support. Bindings live in Steam's config, not a file beside the " +
      "game, so there is nothing here for PlayBound to write.",
  },
  "initial-unity": {
    kind: "native",
    note:
      "Unity Input System, and its shipped action map binds pad controls only under " +
      "<XInputControllerWindows> (Gas = rightTrigger, Clutch = dpad/down, Reset = select, " +
      "read from level0 of build 0313). An Xbox pad works as it is; a DualSense or other " +
      "DirectInput pad does nothing until the launch dialog's Controller choice bridges it " +
      "to a virtual Xbox 360 pad. Players on a wheel turn on WHEEL ENABLED in its settings.",
  },
  openclonk: {
    kind: "native",
    note:
      "Built on SDL2's GameController API, and that part still holds — but the earlier " +
      "note here leaned on the word *recognised* and never checked it. OpenClonk 8.1 is " +
      "the 2018-03-16 build, so its bundled SDL2 predates the DualSense by two years and " +
      "has no entry for it: the log line is a flat \"No Gamepad found\", before any " +
      "mapping question arises. Nothing in a config file fixes that, which is why this " +
      "stays a no-config game — the pad is supplied through SDL_GAMECONTROLLERCONFIG at " +
      "launch instead. See SDL_ENV_GAMES below.",
  },
  "streets-of-rage-remake": {
    kind: "native",
    note:
      "The game configures the first gamepad itself. Its own manual: \"when the " +
      "game starts for the first time, checks are made and the first gamepad is " +
      "configured\", and it ships an in-game remapping screen showing which pad " +
      "number is being bound. There is also nothing PlayBound could safely " +
      "write — v5 keeps no ini or cfg, only savegame/savestate.sor, 356 bytes " +
      "of Bennu binary sitting beside the save.",
  },
  gradius: {
    kind: "native",
    note: "The Godot project ships explicit joypad buttons and axes for movement, fire, upgrades, start and select.",
  },
  "medal-of-honor-retro-remake": {
    kind: "native",
    note:
      "Unreal Engine 4 build whose shipped DefaultInput.ini binds a gamepad itself (read from MOH-WindowsNoEditor.pak): right stick looks, d-pad moves, shoulders strafe, face buttons jump, fire, reload and change weapon. Nothing for PlayBound to write.",
  },
  openseek: {
    kind: "native",
    note: "SDL-mapped gamepads: left stick turns and drives, right stick strafes, buttons rebind under OPTIONS > CONTROLS, and co-op gives each player their own pad, so a bridged phone works as pad two.",
  },
  hurrican: {
    kind: "native",
    /*
     * Worth an entry despite being single-machine: Hurrican's co-op is two
     * players sharing one PC, so the phone-as-controller is how a second
     * player joins without a second physical pad. DX8Joystick.cpp opens both
     * SDL_GameController and raw SDL_Joystick and queries rumble, so a bridged
     * pad is seen as a real device with no remapping needed.
     */
    note: "SDL2 GameController and joystick support with rumble; the second couch player can use a phone as pad two.",
  },
  /*
   * Confirmed by hand on the PC client, not from the store listings: neither
   * the App Store nor Google Play description mentions a gamepad, and the one
   * Play Store hit for "TOUCHSCREEN OR GAMEPAD CONTROLS" belongs to a
   * similar-apps entry for Lara Croft, not to this game.
   */
  "metal-slug-awakening": {
    kind: "native",
    note: "Gamepad works on the Windows client; the mobile builds pair a Bluetooth pad directly.",
  },
  /*
   * 2026-09-22 additions.
   *
   * Quake II and Final Fantasy XI are `native`: both bind a pad themselves and
   * expose their own remapping UI, so there is nothing for PlayBound to write.
   * Writing one anyway would break the module's second rule — never write a file
   * you did not parse — because no hand-configured sample of either format has
   * been captured.
   *
   * OutRun and Hypersomnia are `unsupported`, and that is a verified absence
   * rather than a gap in our coverage: every .cpp/.h/.md in both projects was
   * searched for joystick, gamepad, XInput and DirectInput with no hits, and
   * OutRun's shipped Settings.txt binds only keyboard keys. Saying so here stops
   * the launcher offering phone-as-controller for a game that cannot read it.
   */
  "quake-ii-enhanced": {
    kind: "native",
    note: "The Enhanced build ships full controller support — it was built for the console releases of the 2023 remaster — and remaps in its own options. The bundled 1997 executable is much rougher with a pad.",
  },
  "final-fantasy-xi": {
    kind: "native",
    note: "Designed around a PlayStation 2 pad in 2002; the Windows client binds modern controllers and remaps in its own config tool.",
  },
  outrun: {
    kind: "unsupported",
    note: "Keyboard only. No joystick, gamepad, XInput or DirectInput reference exists anywhere in the SFML source, and the shipped Settings.txt binds only keys — the README's \"customizable controllers\" means key remapping.",
  },
  hypersomnia: {
    kind: "unsupported",
    note: "Mouse and keyboard only. Neither the source nor default_config.json reads a gamepad, and aiming is cursor-driven, so a pad would be a downgrade even if one were wired up.",
  },
  "apex-legends": { kind: "native", note: "Ships Xbox and PlayStation controller layouts." },
  "among-us": { kind: "native", note: "Native controller navigation and gameplay bindings." },
  "goose-goose-duck": { kind: "native", note: "Steam build ships full Xbox controller support." },
  trackmania: { kind: "native", note: "Native analog steering, acceleration and menu navigation." },
  "fishing-planet": { kind: "native", note: "Native Xbox and PlayStation controller support." },
  "sky-children-of-the-light": {
    kind: "native",
    note: "Mobile title — touch controls; optional Bluetooth gamepads work on supported devices.",
  },
  "slapshot-rebound": {
    kind: "native",
    note: "Native Xbox and PlayStation controller support for rink play and menus.",
  },
  "the-dark-mod": {
    kind: "native",
    note: "Gamepad support since 2.09 (XInput); configure bindings in Settings / DarkmodPadbinds.cfg if needed.",
  },
  "the-spike-cross": {
    kind: "native",
    note: "Native Xbox and PlayStation controller support for local volleyball matches.",
  },
  // Keyed by game slug `bombsquad`. Do not alias edition slug `standalone-pc`
  // — that edition id is shared by other titles. Play paths pass the game slug
  // (and edition features already include Controller Support).
  bombsquad: {
    kind: "native",
    note: "Designed for multiple local game controllers; BombSquad Remote is also supported by the game.",
  },
  openmohaa: {
    kind: "native",
    note: "OpenMoHAA is id Tech 3 with joystick cvars; the engine binds pads without a PlayBound config rewrite.",
  },
  "medal-of-honor-allied-assault": {
    kind: "native",
    note: "Played through OpenMoHAA, which binds gamepads natively.",
  },
  wolfenstein: {
    kind: "native",
    note: "ECWolf exposes modern control binding through SDL and keeps the player's own mapping.",
  },
  "renegade-x": {
    kind: "native",
    note: "Totem Arts ships complete Xbox-style bindings for movement, aiming, weapons, menus, scoring, and vehicles in DefaultInput.ini.",
  },
  supertux: { kind: "native", note: "SDL2 binds a pad on detection; defaults cover the whole game." },
  supertuxkart: { kind: "native", note: "Detects pads on first run and writes its own mapping." },
  veloren: { kind: "native", note: "Analog movement, camera and combat are bound by default." },
  "shattered-pixel-dungeon": { kind: "native", note: "Ships D-pad navigation and action-bar mapping." },
  "endless-sky": { kind: "native", note: "Gamepad bindings are exposed in the game's own settings." },
  hedgewars: { kind: "native", note: "Native gamepad input and binding menu in settings." },
  "the-finals": { kind: "native", note: "Native controller support with aim assist options." },
  /*
   * The last three the admin table marks as controller-capable. Recorded so
   * every Yes on that page has an answer here, rather than three that look
   * forgotten.
   */
  valorant: {
    kind: "unwritable",
    note: "Riot live-service install we do not manage; its config is not ours to edit.",
  },
  "wild-rift": {
    kind: "unwritable",
    note: "Mobile title run through an emulator — the pad is bound in the emulator, not the game.",
  },
  "space-station-14": {
    kind: "unsupported",
    note:
      "Round-based roleplay with heavy point-and-click and typing. The developers treat a gamepad as a non-starter — Steam Input community layouts exist, but PlayBound does not offer a controller path that would work well.",
  },
  "star-trek-online": { kind: "native", note: "Native gamepad layout for PC & console." },
  "path-of-exile": { kind: "native", note: "Native controller detection and custom UI layout." },
  "once-human": { kind: "native", note: "Native controller support for combat and inventory." },
  palia: { kind: "native", note: "Native controller support for movement and tools." },
  "call-of-duty-mobile": { kind: "native", note: "External Bluetooth and USB controller detection." },
  warframe: { kind: "native", note: "Full native controller integration and customizable bindings." },
  "albion-online": { kind: "native", note: "Native controller support across PC and mobile." },
  "rainbow-six-siege": { kind: "native", note: "Native controller support with customizable deadzones." },
  "where-winds-meet": { kind: "native", note: "Native controller support for combat and traversal." },
  "war-thunder": { kind: "native", note: "Native controller, HOTAS, and flightstick configuration wizard." },
  "team-fortress-2": { kind: "native", note: "Native Steam controller / gamepad input stack." },
  "genshin-impact": { kind: "native", note: "Native controller support with dedicated button overlays." },
  "counter-strike-2": { kind: "unsupported", note: "Use keyboard and mouse or select a Steam Input keyboard layout. The PlayBound mapping is a preview." },
  dayz: { kind: "unsupported", note: "Use keyboard and mouse on PC. The PlayBound keyboard mapping is a preview." },
  rust: { kind: "native", inputStrategy: "steam_input", verified: false, note: "Enable Steam Input and use Facepunch's layout. Some actions still require keyboard or mouse." },
  "grand-theft-auto-v-legacy": { kind: "native", note: "GTA V supports a pad. FiveM server menus and custom commands may require a keyboard." },
  factorio: { kind: "native", note: "Select Controller in Settings > Controls. Use the on-screen prompts for your pad." },
  "project-zomboid": { kind: "native", note: "Partial support. Keep a keyboard available for server login and chat." },
  satisfactory: { kind: "native", note: "Partial support. Keep a keyboard available for text input." },
  palworld: { kind: "native", note: "Use the in-game gamepad controls." },
  valheim: { kind: "native", note: "Use the in-game gamepad controls." },
  "ark-survival-evolved": { kind: "native", note: "Use the in-game gamepad controls." },
  "ark-survival-ascended": { kind: "native", note: "Use the in-game gamepad controls." },
  enshrouded: { kind: "native", note: "Use the in-game gamepad controls." },
  "7-days-to-die": { kind: "native", note: "Use the in-game gamepad controls." },
  "quake-champions": { kind: "native", note: "Native controller support." },
  holocure: { kind: "native", note: "Native twin-stick and controller mapping." },
  "hurry-curry": {
    kind: "native",
    note: "Native gamepad support for 1–4 local chefs; bots fill empty seats.",
  },
  "hyperdisc-arena": {
    kind: "native",
    note: "Godot reads gamepads directly, including hot-plugged virtual pads. The first controller is player one; bindings can be changed under Options > Controls.",
  },
  "the-legend-of-zelda-return-of-the-hylian": {
    kind: "native",
    note: "Solarus handles gamepad input. Configure the quest's controls in its pause menu; preserve the player's saved bindings.",
  },
  "wendyquest-legend-of-the-four-corner-stones": {
    kind: "native",
    note: "Native full controller support through the Steam game. Preserve in-game bindings; use Steam Input for controller translation if needed.",
  },
  sephiria: {
    kind: "native",
    note: "Native full controller support. Preserve the player's in-game bindings; use Steam Input for device translation when needed.",
  },
  "arma-cold-war-assault-remastered": {
    kind: "native",
    note: "The remaster supports controllers and in-game rebinding. Preserve controller bindings and calibrated deadzones; do not apply classic CWA keyboard emulation.",
  },
  freedoom: {
    kind: "native",
    note: "GZDoom and Zandronum feature native XInput and DirectInput controller detection with built-in analog sticks and triggers.",
  },
  enlisted: { kind: "native", note: "Native controller support for infantry and vehicles." },
  "world-of-sea-battle": { kind: "unknown", note: "Native gamepad coverage is unclear. Use keyboard and mouse or opt into the Windows preview." },
  wreckage: { kind: "native", note: "Standalone Wreckage includes XInput bindings. Right bumper zooms and left bumper sprints." },
  "norco-act-one": { kind: "unsupported", note: "The original Act One demo uses a mouse. The full game received its own gamepad update later." },
  "asphalt-legends": { kind: "native", note: "Native arcade gamepad and steering support." },
  marathon: { kind: "native", note: "Aleph One source port binds controllers natively." },
  "marathon-1": { kind: "native", note: "Aleph One source port binds controllers natively." },
  "marathon-2": { kind: "native", note: "Aleph One source port binds controllers natively." },
  "marathon-infinity": { kind: "native", note: "Aleph One source port binds controllers natively." },
  alephone: { kind: "native", note: "Aleph One source port binds controllers natively." },
  "aleph-one": { kind: "native", note: "Aleph One source port binds controllers natively." },
  openlara: { kind: "native", note: "Native Gamepad API and controller support." },
  "villagers-and-heroes": { kind: "native", note: "Native cross-platform gamepad support." },
  "strikers-club": { kind: "native", note: "Native controller support for stadium matches." },
  brawlhalla: { kind: "native", note: "Native controller support with frame-perfect input." },
  mrboom: { kind: "native", note: "Native multi-gamepad support for up to 8 simultaneous controllers." },
  "super-sidekicks": {
    kind: "native",
    note: "Neo Geo / RetroArch FBNeo binds pads natively; no PlayBound config write needed.",
  },
  "baseball-stars-2": {
    kind: "native",
    note: "Neo Geo / RetroArch FBNeo binds pads natively; no PlayBound config write needed.",
  },
  "soccer-brawl": {
    kind: "native",
    note: "Neo Geo / RetroArch FBNeo binds pads natively; no PlayBound config write needed.",
  },
  "x-men-arcade-remake": {
    kind: "native",
    note: "OpenBOR binds pads natively for up to 4 local players; no PlayBound config write needed.",
  },
  "relic-hunters-zero-remix": {
    kind: "unwritable",
    note:
      "The GOG GameMaker build has built-in XInput support, but no text controller config PlayBound can safely rewrite. Connect an Xbox-compatible pad before launch; DirectInput-only pads may need an XInput wrapper.",
  },
  "dc-universe-online": { kind: "native", note: "Native gamepad layout for powers, combos, and flight." },
  pixreveal: { kind: "native", note: "Companion smartphone / touchscreen controller support." },
  srb2: { kind: "native", note: "Doom engine native XInput/DirectInput gamepad bindings." },
  srb2kart: {
    kind: "native",
    note: "SDL Game Controller API (v1.6+) for Race/Battle pads; no PlayBound config write needed.",
  },
  "lovers-in-a-dangerous-spacetime": {
    kind: "native",
    note: "Native multi-pad support for up to 4 local crew; no PlayBound config write needed.",
  },
  "double-dragon-trilogy": {
    kind: "native",
    note: "Native Xbox 360 / XInput controller support, documented by GOG. Configure both players in the game's controls menu; no keyboard-emulation profile is applied.",
  },
  "bastante-bueno-lucha-libre": {
    kind: "native",
    note: "Prototype v1.4 uses native Xbox-compatible controllers for two-player local matches. Connect both pads before launch. Clicking a menu may switch that menu to mouse input. No keyboard-emulation profile or config rewrite is applied.",
  },
  "city-of-heroes-homecoming": {
    kind: "native",
    note: "Homecoming Issue 26 Page 2 introduced native XInput and Raw Input controllers. Select your device in Options > Controls > Game Controller and configure power bindings. Keyboard/mouse remain useful for chat and menus; no existing binds are overwritten.",
  },
  "dragons-dogma-online": {
    kind: "native",
    note: "The DDON client has native gamepad input (ELECOM publishes DDON-compatible pads). LegacyDDON and Dogma Rising use the client's own control settings. Configure the connected pad in-game; account setup and launcher menus may need keyboard/mouse.",
  },
  "flatout-2": {
    kind: "native",
    note: "Native gamepad and wheel support; no PlayBound config write needed.",
  },
  jfsw: { kind: "native", note: "JFSW Build engine native gamepad support with analog movement and aiming." },
  yorg: { kind: "native", note: "Native SDL2 multi-gamepad split-screen support." },
  torcs: { kind: "native", note: "Native steering wheel, joystick, and controller input." },
  "stunt-rally": { kind: "native", note: "Native 2-4 player gamepad and split-screen controller support." },
  "pokemon-blaze-online": {
    kind: "native",
    note: "In-game Settings -> Controls supports gamepad and joystick input binding natively; no PlayBound config write needed.",
  },
  pokemmo: {
    kind: "native",
    note: "Client Settings -> Control -> Gamepad provides native direct gamepad and joystick mapping; no PlayBound config write needed.",
  },
  "castlevania-revamped": {
    kind: "native",
    note: "Engine includes native XInput and DirectInput controller detection and 8-way whip controls; no PlayBound config write needed.",
  },
  "citadel-remonstered": {
    kind: "native",
    note: "The WebGL port reads any standard gamepad through the browser Gamepad API: sticks move and turn, A/RT/RB shoot, B/LT use, LB sprints. Nothing for PlayBound to write.",
  },
  "hawken-hawkening": {
    kind: "native",
    note: "Unreal Engine client features native gamepad and Xbox controller support for boost-dodging and mech control; no PlayBound config write needed.",
  },
  mindustry: {
    kind: "unwritable",
    note: "Settings live in a binary settings.bin, which we will not rewrite.",
  },
  "mega-man-unlimited": {
    kind: "unwritable",
    note: "GameMaker fan game with no text config to edit.",
  },
  /*
   * Both Zelda fan games use the Solarus 2.x engine, which handles controller
   * mapping natively via SDL2's GameController API. The engine ships with the
   * D-pad wired as a dead zone (not directional commands) and a Lua `axis % 2`
   * arithmetic crash when a gamepad is connected. PlayBound's Solarus repair
   * (maybeRepairZeldaMudoraInstall) patches these at install and launch time.
   * Book of Mudora was moved to the Solarus 2 quest format without migrating
   * its command bindings. PlayBound's install repair also binds A/B/X/Y and
   * Start to the quest's action, attack, item and pause commands.
   */
  "the-legend-of-zelda-book-of-mudora": {
    kind: "native",
    note:
      "Solarus 2.x engine — SDL2 GameController binds the pad natively. " +
      "PlayBound applies a runtime patch to fix the Lua axis crash and wire " +
      "D-pad directions and restore the missing A/B/X/Y command bindings.",
  },
  "the-legend-of-zelda-xd2-mercuris-chess": {
    kind: "native",
    note:
      "Solarus 2.x engine — SDL2 GameController binds the pad natively. " +
      "PlayBound applies a runtime patch to fix the Lua axis crash and wire " +
      "D-pad directions correctly; face buttons work after the patch.",
  },
};

function supportsControllerConfig(gameSlug) {
  return Boolean(GAMES[gameSlug]);
}

/**
 * What the launcher can do for a game's controller support.
 *
 * One call so a caller has a single branch rather than checking two maps and
 * inferring the third case from both being empty.
 */
function controllerSupportFor(gameSlug, editionSlug = null) {
  if (gameSlug === "minecraft") {
    return ["bedrock", "minecraft-bedrock"].includes(editionSlug)
      ? { kind: "native", note: "Minecraft for Windows supports gamepads." }
      : { kind: "unsupported", note: "Choose Bedrock for native gamepad controls. Vanilla Java uses keyboard and mouse." };
  }
  if (GAMES[gameSlug]) {
    return {
      kind: "config",
      verified: GAMES[gameSlug].verified,
      ...(GAMES[gameSlug].readsDirectInputEditions ? { readsDirectInputEditions: GAMES[gameSlug].readsDirectInputEditions } : {}),
    };
  }
  const known = NO_CONFIG_NEEDED[gameSlug];
  if (known) return { ...known };
  return { kind: "unknown", note: "Not assessed." };
}

/**
 * Where the config lives, given the install directory.
 *
 * Returns null rather than guessing when the install location is unknown —
 * writing a config into the wrong folder is worse than not writing one.
 */
function configPathFor(gameSlug, installDir, ctx = defaultContext()) {
  const entry = GAMES[gameSlug];
  if (!entry) return null;
  /*
   * An entry either sits at a fixed place inside the install — the case for
   * the portable engines — or has to look, because the config may be under the
   * user profile instead. The looking kind returns null when nothing is there,
   * which is correct: the game has not written a config for us to amend.
   */
  if (entry.resolve) {
    try {
      return entry.resolve({ ...ctx, installDir }) || null;
    } catch {
      return null;
    }
  }
  if (!installDir) return null;
  return path.join(installDir, entry.file);
}

/**
 * The file's new contents, or null to leave it alone.
 *
 * Null covers every "do nothing" case on purpose — unknown game, already
 * configured, unrecognised format, no pad — so the caller has one branch
 * rather than four.
 */
function applyProfile(gameSlug, textOrBuf, profile) {
  const entry = GAMES[gameSlug];
  if (!entry || !profile) return null;
  if (entry.binary) {
    const buf = Buffer.isBuffer(textOrBuf) ? textOrBuf : Buffer.from(String(textOrBuf || ""), "latin1");
    if (!entry.needsConfig(buf, profile)) return null;
    return entry.apply(buf, profile);
  }
  if (!entry.needsConfig(textOrBuf, profile)) return null;
  return entry.apply(textOrBuf, profile);
}


/**
 * Games whose bundled SDL is older than the player's pad.
 *
 * SDL only reports a *game controller* for a device it has a mapping for;
 * anything else is a bare joystick, and an engine that asks for a controller
 * sees nothing. A build from 2018 cannot know a pad from 2020, so no amount of
 * in-game configuration helps — the mapping has to reach SDL before the engine
 * starts, and SDL_GAMECONTROLLERCONFIG is the documented way to do that.
 *
 * Deliberately narrow. Setting this for a game whose SDL already knows the pad
 * would override a correct built-in mapping with ours, so a slug earns a place
 * here only after its own log has been read and found wanting.
 */
const SDL_ENV_GAMES = new Set(["openclonk"]);

/**
 * Controller mappings to inject at launch, or null when the game needs none.
 *
 * Newline-separated, which is the format SDL_GAMECONTROLLERCONFIG parses. The
 * mappings themselves are shared with the OpenMW writer rather than copied, so
 * a correction to a pad's layout reaches both.
 */
function sdlControllerEnv(slug) {
  if (!SDL_ENV_GAMES.has(String(slug || ""))) return null;
  return { SDL_GAMECONTROLLERCONFIG: CONTROLLER_MAPPINGS.join("\n") };
}

module.exports = {
  SDL_ENV_GAMES,
  sdlControllerEnv,
  GAMES,
  NO_CONFIG_NEEDED,
  supportsControllerConfig,
  controllerSupportFor,
  configPathFor,
  applyProfile,
  openTyrianJoystickBlock,
  luantiJoystickBlock,
  gzDoomBindings,
  editIniSection,
};
