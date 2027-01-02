import type { Game } from "@/lib/data/types";
import type { ControlBinding, ControlSchemeBlock } from "./types";

type Guide = {
  mode: "setup" | "native" | "writer" | "manual" | "flightstick" | "wheel" | "touch" | "keyboard" | "vr";
  notes: string;
  bindings: ControlBinding[];
  sourceUrl?: string;
  keyboard?: KeyboardReference;
};

// These stores document PC gamepad support. The layouts below are our
// suggestions. They are useful even for fresh records with no keyboard guide.
function padGuide(app: number, notes: string, bindings: Record<string, string>): Guide {
  return {
    mode: "setup",
    sourceUrl: "https://store.steampowered.com/app/" + app + "/",
    notes,
    bindings: Object.entries(bindings).map(([input, action]) => ({ action, input })),
  };
}

const driving = { "Left stick": "Steer", RT: "Accelerate", LT: "Brake" };
const shooter = { "Left stick": "Move", "Right stick": "Look", RT: "Fire" };

function metalSlug(edition: 2 | 4): Guide {
  return {
    mode: "setup",
    sourceUrl: "https://www.gog.com/en/game/metal_slug_" + edition,
    notes: "Set the three arcade actions in the game’s controller settings. Try jumping and firing together before starting a two-player run.",
    bindings: [
      { input: "D-pad", action: "Move, crouch or aim up" },
      { input: "X", action: "Shoot" },
      { input: "A", action: "Jump" },
      { input: "B", action: "Throw grenade" },
    ],
  };
}

const pcPadGuides: Record<string, Guide> = {
  "death-rover": padGuide(5715370,
    "Steam lists partial controller support. Try these assignments in Steam Input if you need a custom layout. In Ball Rover, catch a ball with the magnet and fire it back. Check your fire button again when the round switches to tanks or aircraft.",
    { "Left stick": "Move the rover", "LT / L2": "Catch with the magnet in Ball Rover",
      "RT / R2": "Fire a captured ball or shoot in Tank and Air Rover" }),
  "cubic-odyssey": padGuide(3400000,
    "Start on foot. Try scanning a resource, mining it and switching slots before takeoff. Check the flight prompts separately for warp and stabilization.",
    { ...shooter, LT: "Secondary fire", A: "Jump", B: "Crouch", X: "Interact", Y: "Scanner",
      LB: "Previous slot", RB: "Next slot", "Left stick press": "Run", View: "Inventory", "D-pad up": "Map" }),
  "path-of-titans": {
    mode: "setup", sourceUrl: "https://support.alderongames.com/hc/en-us/articles/4405227170969-Gameplay-F-A-Q",
    notes: "Suggested Xbox layout. Assign abilities for the dinosaur you are playing. Check precise movement while circling a nearby object before entering combat.",
    bindings: [
      { input: "Left stick", action: "Move" }, { input: "Right stick", action: "Look around" },
      { input: "Left stick press", action: "Sprint" }, { input: "LT", action: "Precise movement" },
      { input: "RT", action: "Primary attack" }, { input: "X", action: "Interact or gather" },
      { input: "View", action: "Map" },
    ],
  },
  blackwake: padGuide(420290,
    "Partial support. Practice loading, aiming and firing a cannon before joining a crew. Keep the keyboard available for crew chat and orders.",
    { ...shooter, LT: "Aim", X: "Interact with cannon", Y: "Switch equipment", A: "Jump", RB: "Reload" }),
  cs2d: padGuide(666220,
    "Partial support. Aim on the map with the right stick. Try buying a weapon, firing, then reloading on an empty server before joining a team.",
    { "Left stick": "Move", "Right stick": "Aim cursor", RT: "Attack", LT: "Secondary attack",
      X: "Reload", A: "Use", Y: "Switch weapon", View: "Buy menu" }),
  dysterra: padGuide(1527890,
    "Partial support. Test gathering and looting in a solo world. Keep the mouse nearby for inventory management and building.",
    { ...shooter, LT: "Aim", X: "Interact or gather", Y: "Switch weapon", RB: "Reload",
      A: "Jump", B: "Crouch", View: "Inventory" }),
  "no-love-lost": padGuide(1873120,
    "Partial support. Practice swapping between your weapon and hoverboard before heading for extraction. Keep the keyboard nearby for menus.",
    { ...shooter, LT: "Aim", X: "Interact", Y: "Switch weapon", A: "Jump", RB: "Reload", LB: "Hoverboard" }),
  "pre-fortress-2": padGuide(3555120,
    "For the Steam version with partial controller support. The standalone mod can differ. Leave room for both grenade types and check your class loadout after spawning.",
    { ...shooter, LT: "Secondary attack", LB: "First grenade", RB: "Second grenade",
      A: "Jump", B: "Crouch", X: "Reload", Y: "Switch weapon" }),
  zeldamon: {
    mode: "native", sourceUrl: "https://zeldamon.pages.dev/src/input.js",
    notes: "Press a button with the game tab focused. Labels use Xbox positions. The bottom face button confirms and either adjacent face button backs out.",
    bindings: [
      { input: "D-pad", action: "Move" }, { input: "A", action: "Talk or confirm" },
      { input: "B / X", action: "Back" }, { input: "LB / LT", action: "Run" },
      { input: "Menu / Y", action: "Start or menu" }, { input: "Left stick click", action: "Sneak" },
      { input: "Right stick click", action: "Center camera" },
    ],
  },
  "formula-max": {
    mode: "native", sourceUrl: "https://le-capitaine.itch.io/formula-max",
    notes: "Demo 8. Steer against a slide to drift. A side attack during a slide turns into a spin. Free look switches cruise on.",
    bindings: [
      { input: "Left stick", action: "Steer or adjust altitude" }, { input: "A / Cross", action: "Accelerate" },
      { input: "X / Square", action: "Boost" }, { input: "B / Circle", action: "Toggle cruise" },
      { input: "LT / RT", action: "Slide on track or roll in the air" }, { input: "LB / RB", action: "Side attack" },
      { input: "D-pad", action: "Change camera" }, { input: "Right stick", action: "Free look and zoom" },
    ],
  },
  "offroad-recomp": {
    mode: "native", sourceUrl: "https://github.com/deten/offroad-recomp/blob/v0.17.1/src/core/config.cpp",
    notes: "Default Xbox labels. Add a credit before starting an arcade race. Press F3 to test a pad or open Options > Controls to rebind.",
    bindings: [
      { input: "Left stick / D-pad", action: "Steer" }, { input: "RT", action: "Accelerate" },
      { input: "A", action: "Nitro" }, { input: "Back / View", action: "Insert coin or console Start" },
      { input: "LT", action: "Hold to rewind offline" }, { input: "LB", action: "Switch view" },
      { input: "Menu", action: "Pause" },
    ],
  },
  "metal-slug-2": metalSlug(2),
  "metal-slug-4": metalSlug(4),

  "star-wars-jedi-knight-jedi-academy": {
    ...padGuide(6020,
      "Check joystick settings before starting. Keep jump and Force on separate inputs so you can use a power in midair.",
      { "Left stick": "Move", "Right stick": "Look", RT: "Attack", LT: "Alternate attack", A: "Jump", X: "Use", RB: "Use selected Force power", LB: "Next Force power" }),
    keyboard: {
      label: "Jedi Academy PC controls", notes: "Keyboard defaults for the original PC release.",
      sourceUrl: "https://strategywiki.org/wiki/Star_Wars_Jedi_Knight%3A_Jedi_Academy/Controls",
      keys: [
        { input: "WASD", action: "Move" }, { input: "Mouse", action: "Look" }, { input: "Space", action: "Jump" },
        { input: "Left click", action: "Attack" }, { input: "R", action: "Use" },
        { input: "F", action: "Use selected Force power" }, { input: "E", action: "Next Force power" },
      ],
    },
  },
  "ardenfall": padGuide(1154960,
    "Check the prompts in your installed build before starting a fight. Keep a mouse available for inventory screens.",
    { "Left stick": "Move", "Right stick": "Look", RT: "Attack", A: "Jump", X: "Interact" }),
  "caravan-sandwitch": padGuide(1582650,
    "Take the van out on a straight road first. Check the camera both on foot and behind the wheel before lining up a jump.",
    { "Left stick": "Walk or steer", "Right stick": "Look around", A: "Jump", X: "Interact", RT: "Accelerate the van", LT: "Brake" }),
  "arcane-merchant": padGuide(4086760,
    "Try placing one item on a shelf before opening the shop. Keep the confirm and cancel buttons next to each other for trading.",
    { "Left stick": "Move", A: "Interact or confirm a purchase", B: "Back out of a trade", "D-pad": "Navigate shop menus" }),
  "drift-legends-2": padGuide(3664010,
    "Use the triggers for fine throttle control. Tap the handbrake to start a slide, then balance it with the throttle.",
    { ...driving, A: "Handbrake" }),
  "old-school-rally": padGuide(2824660,
    "Keep the handbrake under your thumb for hairpins. If you use a manual gearbox, put both shifts on the shoulders.",
    { ...driving, A: "Handbrake", LB: "Shift down", RB: "Shift up" }),
  "parking-garage-rally-circuit": padGuide(2737300,
    "Try a single turn before chaining drifts. Make sure a second pad controls a separate car before racing in split screen.",
    { ...driving, A: "Drift" }),
  "super-woden-rally-edge": padGuide(3218630,
    "Test the handbrake in a tight corner first. Keep steering sensitivity low enough to hold a line on gravel.",
    { ...driving, A: "Handbrake" }),
  "no-plates": padGuide(5539470,
    "Keep the weapon button separate from braking so you can return fire on the way into a corner. Check your build’s prompts.",
    { ...driving, RB: "Fire weapon" }),
  "risk-of-rain-2": padGuide(632360,
    "Keep both thumbs on the sticks while rotating through your survivor’s four skills. Try it with Commando before changing survivors.",
    { "Left stick": "Move", "Right stick": "Aim", RT: "Primary skill", LT: "Secondary skill", LB: "Utility skill", RB: "Special skill", A: "Jump", X: "Interact", Y: "Use equipment" }),
  "easy-red-2": padGuide(1324780,
    "Start as infantry. Vehicles and squad commands use separate controls, so check those prompts before taking the driver’s seat.",
    { ...shooter, LT: "Aim down sights", X: "Reload", B: "Crouch", Y: "Switch weapon" }),
  "mass-effect-legendary-edition": padGuide(1328670,
    "This covers Shepard on foot. Check the current game’s prompts when switching between campaigns or taking the Mako out.",
    { ...shooter, LT: "Aim", A: "Interact", RB: "Power wheel", LB: "Weapon wheel" }),
  "star-wars-dark-forces-remaster": padGuide(2292260,
    "Check that you can look up, jump and reach wall switches in the first Imperial base. Keep the map within easy reach.",
    { ...shooter, A: "Jump", X: "Use door or switch", RB: "Next weapon", View: "Map" }),
  "monday-night-combat": padGuide(63200,
    "Check both fire modes and the jetpack on your chosen class. Keep a mouse available for menus.",
    { ...shooter, LT: "Secondary fire", A: "Jump or use jetpack", Y: "Switch weapon" }),
  "smith-and-winston": padGuide(942250,
    "Practice moving sideways while aiming at the same block. For local co-op, check that each player controls a separate robot.",
    { "Left stick": "Move", "Right stick": "Aim", RT: "Shoot", A: "Jump" }),
  "zombies-ate-my-neighbors-and-ghoul-patrol": padGuide(1137970,
    "For Zombies Ate My Neighbors, keep the water pistol and the inventory item on separate buttons. Check the layout again when switching to Ghoul Patrol.",
    { "D-pad": "Move", A: "Fire weapon", B: "Use item", X: "Cycle weapons", Y: "Cycle items" }),
};

// Recommendations are PlayBound assignments, never publisher defaults or hardware tests.
// PC action names follow the respective game's catalog controls and the launcher config writers.
type KeyboardReference = {
  sourceUrl?: string;
  label: string;
  notes: string;
  keys: ControlBinding[];
  layout?: "Suggested layout";
};

// Each tuple pairs a documented desktop action with a suggested, optional pad input.
function desktopGuide(label: string, sourceUrl: string, notes: string,
  actions: [key: string, action: string, suggestion: string][], layout?: KeyboardReference["layout"]): Guide {
  return { mode: "manual", notes, sourceUrl,
    keyboard: { label, notes, layout, keys: actions.map(([input, action]) => ({ input, action })) },
    bindings: actions.map(([key, action, input]) => ({ input, action: action + " (" + key + ")" })) };
}

export const inputGuides: Readonly<Record<string, Guide>> = {
  "dystopia": desktopGuide(
    "Dystopia Basics · Important keys", "https://steamcommunity.com/sharedfiles/filedetails/?id=2578500271",
    "Press M to change your loadout. Check the function keys assigned to your implants before leaving spawn. Deckers can put the three hacking programs on the D-pad to reach them in cyberspace.",
    [
      ["M", "Choose team, class, weapons and implants", "Menu"], ["E", "Activate a button", "X"],
      ["1", "Run first hacking program", "D-pad left"], ["2", "Run second hacking program", "D-pad up"],
      ["3", "Run third hacking program", "D-pad right"], ["V", "Open voice commands", "D-pad down"],
      ["Tab", "Check the scoreboard", "View"],
    ]),
  "zombie-panic": desktopGuide(
    "Zombie Panic! · Half-Life client actions", "https://github.com/Monochrome-Inc/ZombiePanic-HL/blob/70ec7745c28491e361c8371084b26bd1552e55ec/src/game/client/input.cpp",
    "Suggested keys for the original Half-Life game. Check Options → Keyboard and assign these yourself if needed. Keep Use and Reload separate so you can work a door without starting a reload.",
    [
      ["W / A / S / D", "Move", "Left stick"], ["Mouse", "Look around", "Right stick"],
      ["Left mouse button", "Attack", "RT"], ["Right mouse button", "Secondary attack", "LT"],
      ["E", "Use", "X"], ["R", "Reload", "RB"], ["Space", "Jump", "A"],
      ["Left Ctrl", "Crouch", "B"], ["Tab", "Check the scoreboard", "View"],
    ], "Suggested layout"),
  "battalion-legacy": desktopGuide(
    "Battalion 1944 PC key bindings", "https://www.magicgameworld.com/battalion-1944-pc-keyboard-controls-key-bindings/",
    "Start with the original Battalion 1944 bindings and compare them with your Legacy settings. Put lean on the bumpers so you can peek around a corner without taking your thumbs off the sticks.",
    [
      ["W / A / S / D", "Move", "Left stick"], ["Mouse", "Aim", "Right stick"],
      ["Left mouse button", "Fire", "RT"], ["Right mouse button", "Toggle sights", "LT"],
      ["Q", "Lean left", "LB"], ["E", "Lean right", "RB"],
      ["Left Shift", "Toggle running", "Left stick click"], ["Space", "Jump", "A"],
      ["C", "Toggle crouch", "B"], ["Left Ctrl", "Go prone or stand up", "D-pad down"],
    ]),
  "broke-protocol": desktopGuide(
    "Broke Protocol beginner guide", "https://github.com/broke-protocol/broke-protocol/wiki/Beginners-Guide",
    "Point at an object before opening the menu. Look at a car and choose Drive to get behind the wheel. Assign equipment to keys 1 through 4 before using the D-pad shortcuts.",
    [
      ["W / A / S / D", "Walk or drive", "Left stick"], ["Mouse", "Look or point", "Right stick"],
      ["Middle mouse button", "Open interactions", "RB"], ["Left mouse button", "Select a menu item", "RT"],
      ["1", "Equipment slot 1", "D-pad up"], ["2", "Equipment slot 2", "D-pad right"],
      ["3", "Equipment slot 3", "D-pad down"], ["4", "Equipment slot 4", "D-pad left"],
    ]),
  "might-and-magic-4-5-world-of-xeen": desktopGuide(
    "World of Xeen manual", "https://www.mogelpower.de/manuals/Might_and_Magic_World_of_Xeen_Manual_English.pdf#page=32",
    "Use the D-pad to move one square at a time. Hold Ctrl while turning to sidestep. Check your food before resting and keep the mouse available for portraits and inventory.",
    [
      ["Up / Down", "Step forward or back", "D-pad up / down"], ["Left / Right", "Turn", "D-pad left / right"],
      ["Ctrl", "Hold to sidestep with left or right", "LT"], ["Space", "Use what is in front of you", "A"],
      ["C", "Open casting or cast the selected spell", "X"], ["Enter", "Confirm selection", "Y"],
      ["R", "Rest", "View"], ["Mouse", "Move the pointer", "Right stick"], ["Left mouse button", "Select", "RT"],
    ]),
  "nova-life-amboise": desktopGuide(
    "Nova-Life PC controls", "https://www.magicgameworld.com/pc-controls-for-nova-life-amboise/",
    "These movement keys use a French AZERTY keyboard. Match the four directions to your in-game movement keys first. Keep push-to-talk separate from the interaction menu.",
    [
      ["Z / Q / S / D", "Walk", "Left stick"], ["Left Shift", "Sprint", "Left stick click"],
      ["F", "Interact", "A"], ["F4", "Open interactions", "Y"], ["F1", "Show or hide the pointer", "View"],
      ["V", "Change view", "Right stick click"], ["X", "Push to talk", "LB"],
      ["L", "Switch headlights", "D-pad up"], ["H", "Sound the horn", "D-pad down"],
    ]),
  "pirates-vikings-and-knights-ii": desktopGuide(
    "PVKII player guide", "https://www.pvkii.com/playerguide/playerguide.html",
    "Hold a swing to charge it, then release to strike. You can cancel a swing with a parry. With a shield equipped, keep blocking and press attack for a shield bash.",
    [
      ["W / A / S / D", "Move and choose a swing direction", "Left stick"], ["Mouse", "Look", "Right stick"],
      ["Left mouse button", "Attack", "RT"], ["Right mouse button", "Parry, block or aim", "LT"],
      ["Middle mouse button", "Use a charged special", "RB"], ["Tab", "Show scores", "View"],
    ]),
  "project-5-sightseer": desktopGuide(
    "Sightseer PC shortcuts", "https://www.cheatbook.de/files/project-5-sightseer.htm",
    "Open the map and pick a marker before sending a scout. Use the cargo shortcut when your vehicle is close to a drop. These shortcuts cover exploration. Keep the mouse handy for building.",
    [
      ["Mouse", "Point at a target", "Right stick"], ["Left mouse button", "Select", "RT"],
      ["Right mouse button", "Open vehicle actions or place a map marker", "LT"],
      ["M", "World map", "View"], ["V", "Send a scout drone", "Y"], ["G", "Collect nearby cargo", "X"],
      ["I", "Inventory", "D-pad up"], ["T", "Trade routes", "D-pad left"],
      ["Y", "Research", "D-pad right"], ["U", "Daily summary at an outpost", "D-pad down"],
    ]),
  "valor-mmo": {
    mode: "native", sourceUrl: "https://www.valormmo.com/whats-new",
    notes: "Use the on-screen button hints to find skills on each hotbar. To change a binding, open Menu, then Controls and Key Bindings.",
    bindings: [
      { input: "Left stick", action: "Move" },
      { input: "Right stick", action: "Turn the camera" },
      { input: "Hold LT, RT or View", action: "Show alternate actions on the face buttons and D-pad" },
      { input: "D-pad or stick", action: "Move through a menu" },
      { input: "B or Menu", action: "Close the current screen" },
    ],
  },
  "medieval-lands": {
    mode: "manual", sourceUrl: "https://www.reddit.com/r/indiegames/comments/1ungwgx",
    notes: "Medieval Lands starts in point-and-click mode. For a simple mouse layout, use the right stick and trigger together. If you prefer direct movement, enable WASD in the game before mapping the left stick. Keep the keyboard handy for chat.",
    bindings: [
      { input: "Right stick", action: "Move the mouse pointer" },
      { input: "RT", action: "Click a destination (left mouse button)" },
      { input: "Left stick", action: "Walk in WASD mode (W, A, S, D)" },
    ],
  },
  "snapshot-vr": {
    mode: "vr", sourceUrl: "https://steamcommunity.com/app/1133580/allnews/",
    notes: "Stand above crouch height and run into the side of the low snake beam to vault. Wait for the cooldown before trying again. Quest button names are shown.",
    bindings: [
      { input: "Move the tracked marker hand", action: "Aim the marker", group: "Combat" },
      { input: "B or Y while running into the beam", action: "Vault the snake", group: "Movement" },
    ],
  },
  ...pcPadGuides,
  "scp-containment-breach": desktopGuide(
    "SCP – Containment Breach 1.3.11 · ReadMe.txt",
    "https://github.com/Regalis11/scpcb/blob/edb8fe0840b78f14d1aef3a0bf6174630e7be296/ReadMe.txt",
    "Original Windows game only. Keep blink and sprint on separate buttons so you can use both while moving. In the inventory, double-tap RT to use an item or hold RT and drag to combine items. Check any custom bindings in Options first.",
    [
      ["W / A / S / D", "Move", "Left stick"], ["Mouse", "Look or move cursor", "Right stick"],
      ["Space", "Blink", "LB"], ["Left Shift", "Sprint", "LT"], ["Left Ctrl", "Crouch", "B"],
      ["Left mouse button", "Pick up or interact", "RT"], ["Tab", "Inventory", "Y"],
      ["F5", "Save when allowed", "D-pad up"],
    ]),

  "motocross-madness-2": {
    mode: "wheel", bindings: [],
    notes: "For the original PC release, check the steering axis on level ground. Practice shifting weight with the pedals before landing a jump.",
  },
  "slipstream-5000": {
    mode: "flightstick", bindings: [],
    notes: "Choose joystick control and center the stick before the race. Pull back to climb. Keep the keyboard nearby to change weapons.",
  },
  soldat: desktopGuide(
    "Soldat manual · Default controls", "https://static.soldat.pl/man/manual-en.html#KLAWISZE",
    "Keep aim independent of movement. Try a backwards jump followed by jets for a backflip. Use the keyboard for chat.",
    [
      ["A / D", "Run left or right", "Left stick horizontal"], ["Mouse", "Aim", "Right stick"],
      ["W", "Jump", "A"], ["S", "Crouch", "B"], ["X", "Go prone", "D-pad down"],
      ["Left mouse button", "Fire", "RT"], ["Right mouse button", "Fly with jets", "LT"],
      ["E", "Throw grenade", "RB"], ["Q", "Switch weapon", "Y"], ["R", "Reload", "X"],
    ]),

  // Steam build 26778537, sharedassets0.assets, Default Input > Player.
  // The separate Unity sample actions are not the game's bindings.
  "sport-animals": desktopGuide(
    "Sport Animals · Windows default controls (Steam build 26778537)",
    "https://store.steampowered.com/app/3950190/Sport_Animals/",
    "Try a dash, jump and throw in practice before joining a lobby. For an optional Steam Input layout, map the left stick to WASD and the right stick to the mouse.",
    [
      ["W / A / S / D", "Move forward, left, back or right", "Left stick"],
      ["Mouse", "Look around and aim", "Right stick"],
      ["Left mouse button", "Throw the ball", "RT"],
      ["Left Shift", "Dash", "LT"],
      ["Space", "Jump", "A"],
      ["E", "Emote", "Y"],
      ["Tab", "Scoreboard", "View"],
      ["Esc", "Pause", "Menu"],
      ["R", "Reset", "D-pad down"],
    ],
  ),
  "gangsters-organized-crime": desktopGuide(
    "Gangsters instruction manual · Using the mouse",
    "https://www.scribd.com/document/211002430/Gangsters-Instuction-Manual",
    "For the original PC game, set the right stick to mouse movement. Hold RT while you draw a box around city blocks. Hold LT instead to pan across town. Click the question mark, then a control, for help. OpenGangsters has its own menus.",
    [
      ["Move mouse", "Point at a block or menu item", "Right stick"],
      ["Left mouse button", "Select, or hold and drag to mark an area", "RT"],
      ["Right mouse button", "Hold and move the pointer to scroll the map", "LT"],
    ],
  ),
  feudlock: {
    mode: "keyboard",
    notes: "Press the period key to find an idle villager. Tap H to return to your Town Center.",
    sourceUrl: "https://feudlock.com/",
    bindings: [],
    keyboard: {
      label: "FeudLock in-game controls",
      notes: "Select a villager first to open the building options.",
      keys: [
        { input: "Left click or drag", action: "Select units" },
        { input: "Double click", action: "Select units of the same type" },
        { input: "Right click", action: "Move, gather, build or attack" },
        { input: "Q / E", action: "Build with a villager" },
        { input: "WASD", action: "Move the camera" },
        { input: "H", action: "Jump to your Town Center" },
        { input: ".", action: "Find the next idle villager" },
        { input: "F", action: "Attack move" },
        { input: "J", action: "Jump to the last attack" },
        { input: "G", action: "Mark a location" },
        { input: "Enter", action: "Chat" },
      ],
    },
  },
  "pirates-online-classic": desktopGuide("Pirates Online Classic controls", "https://piratesclassic.online/help",
    "Stop auto-run with a movement key before boarding. Keep chat and sign-in on the keyboard.", [
      ["WASD", "Move and turn", "Left stick"], ["Mouse", "Look around", "Right stick"],
      ["Left click", "Interact", "LT"], ["Ctrl", "Draw weapon or attack", "RT"],
      ["R", "Auto-run", "Left stick click"], ["Tab", "Open sea chest", "View"], ["Esc", "Main menu", "Menu"],
    ]),


  "graalonline": desktopGuide("GraalOnline Zone tutorial", "https://www.graalonline.com/zone/about/wiki?page=Worlds%2FZone%2FTutorial",
    "Zone on a QWERTY keyboard only. The action key changes with the object in front of you. Other Graal worlds use different controls.", [
      ["Arrow keys", "Move", "D-pad"], ["Space", "Fire weapon", "RT"], ["Q", "Open menu", "Menu"],
      ["A", "Crawl, pull or carry", "A"], ["F7", "Read private messages", "View"],
    ]),
  "steel-and-rubble-line-of-contact": desktopGuide("Version 9.33 orders and inventory", "https://vanadislab.itch.io/steel-and-rubble/devlog/1857651/version-933-is-out",
    "Point to a soldier and hold the selection modifier while clicking to select the squad. Hold the order button to pick a stance or route.", [
      ["Mouse", "Point at soldier or terrain", "Right stick"], ["Left click", "Select", "RT"],
      ["Right click", "Hold for orders or inspect dropped gear", "LT"], ["Ctrl", "Hold for squad selection", "LB"],
      ["Shift", "Hold for inventory shortcut", "RB"], ["I", "Open inventory while holding Shift", "Y"],
    ]),
  "arma-3": {
    ...desktopGuide("Bohemia infantry field manual", "https://community.bistudio.com/wiki/Arma_3%3A_Field_Manual_-_Infantry_Controls",
      "Partial controller support. Set up infantry controls in the game. Keep a keyboard handy for squad orders and menus. Available bindings vary by platform.", [
        ["WASD", "Move", "Left stick"], ["Mouse", "Look", "Right stick"], ["Left Shift", "Sprint", "Left stick click"],
        ["Q", "Lean left", "LB"], ["E", "Lean right", "RB"], ["Left Alt", "Hold for free look", "LT"],
        ["Z", "Go prone", "B"], ["Left click", "Fire", "RT"], ["R", "Reload", "X"],
      ]),
    mode: "setup",
  },
  "project-reality-bf2": desktopGuide("Project Reality default controls", "https://www.realitymod.org/manual/en/set-up.html",
    "Keep local voice separate from squad radio. Test both in Mumble before leaving the spawn screen. Vehicle controls vary.", [
      ["WASD", "Move", "Left stick"], ["Mouse", "Look", "Right stick"], ["Left click", "Fire", "RT"],
      ["Right click", "Alternate fire or sights", "LT"], ["R", "Reload", "X"], ["H", "Local voice", "LB"],
      ["Numpad 0", "Squad radio", "RB"],
    ]),
  "might-and-magic-7-for-blood-and-honor": desktopGuide("Might and Magic VII manual, combat", "https://mocagh.org/nwc/mm7-manual.pdf#page=35",
    "Combat shortcuts for the active character. Point at a creature before attacking. Set each caster’s quick spell in the spellbook.", [
      ["Mouse", "Point at a target", "Right stick"], ["Left click", "Select or attack target", "RT"],
      ["A", "Attack", "A"], ["S", "Cast quick spell", "X"], ["C", "Open spellbook", "Y"],
    ]),
  "dune-2000": desktopGuide("Dune 2000 PC orders", "https://files.gruntmods.com/wp-content/uploads/2014/10/Dune-2000-Gruntmods-Edition-Manual.pdf#page=24",
    "Box a squad with the trigger. Hold the force-move modifier while clicking to drive a tank through infantry. Keep group assignment on the keyboard.", [
      ["Mouse", "Point", "Right stick"], ["Left click", "Select or issue order", "RT"], ["Right click", "Deselect", "LT"],
      ["Ctrl", "Hold for force fire", "LB"], ["Alt", "Hold for force move", "RB"], ["S", "Stop", "B"],
    ]),
  "empire-total-war": desktopGuide("Empire campaign shortcuts", "https://www.magicgameworld.com/total-war-empire-definitive-edition-keyboard-shortcuts-hotkeys/",
    "Campaign map only. Leave End Turn on the keyboard so a stray press never gives your rivals another turn.", [
      ["WASD", "Pan camera", "Left stick"], ["Mouse", "Point", "Right stick"], ["Left click", "Select", "RT"],
      ["Right click", "Move selected piece", "LT"], ["X", "Raise camera", "RB"], ["Z", "Lower camera", "LB"],
      ["Space", "Toggle faster animations", "Y"], ["Esc", "Open options", "Menu"],
    ]),
  "total-annihilation-commander-pack": desktopGuide("Total Annihilation manual", "https://taguide.tauniverse.com/pages/tamanual.html",
    "Choose the right-click interface first. Hold Shift while selecting extra units or queuing building orders.", [
      ["Mouse", "Point", "Right stick"], ["Left click", "Select units", "RT"], ["Right click", "Issue order", "LT"],
      ["Shift", "Extend selection or queue", "LB"], ["S", "Stop", "B"], ["P", "Patrol", "Y"],
    ]),
  "star-wars-battlefront-ii-classic-2005": {
    keyboard: {
      label: "PC manual, page 3", notes: "Infantry controls in the original 2005 PC game.",
      keys: [
        { input: "WASD", action: "Move" }, { input: "Mouse", action: "Look" },
        { input: "Left click", action: "Primary attack" }, { input: "Right click", action: "Secondary attack" },
        { input: "Space", action: "Jump" }, { input: "C", action: "Crouch" },
        { input: "R", action: "Reload" }, { input: "E", action: "Enter or exit vehicle" },
        { input: "Shift", action: "Sprint" }, { input: "Q", action: "Target lock" },
        { input: "Z", action: "Zoom" }, { input: "1 / 2", action: "Cycle primary / secondary weapon" },
      ],
    },
    mode: "manual",
    notes: "Use this layout for infantry in the original PC release. Vehicles and starfighters have their own settings under Controls.",
    sourceUrl: "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/6060/manuals/BF2_Manual-English.pdf",
    bindings: [
      { input: "Left stick", action: "Move (WASD)" },
      { input: "Right stick", action: "Look (mouse)" },
      { input: "RT", action: "Primary attack (left click)" },
      { input: "LT", action: "Secondary attack (right click)" },
      { input: "A", action: "Jump (Space)" },
      { input: "B", action: "Crouch (C)" },
      { input: "X", action: "Reload (R)" },
      { input: "Y", action: "Enter or exit vehicle (E)" },
      { input: "LB", action: "Sprint (Shift)" },
      { input: "RB", action: "Target lock (Q)" },
    ],
  },
  rimworld: {
    mode: "manual",
    sourceUrl: "https://rimworldwiki.com/wiki/Controls",
    notes: "For a manual Steam Input layout, pause before dragging a selection box. Keep the keyboard close for shortcuts and naming colonists.",
    bindings: [
      { action: "Move the pointer (mouse)", input: "Right stick" },
      { action: "Pan the map (WASD)", input: "Left stick" },
      { action: "Select or drag (left click)", input: "RT" },
      { action: "Orders menu (right click)", input: "LT" },
      { action: "Pause or resume (Space)", input: "A" },
      { action: "Zoom (mouse wheel up or down)", input: "RB / LB" },
    ],
  },
  "pixreveal": {
    mode: "manual",
    notes: "Use a slow pointer to pick a single square. Once the answers appear, use the D-pad to move between choices and A to submit.",
    bindings: [
      { action: "Point at a pixel (mouse)", input: "Right stick" },
      { action: "Reveal a pixel (left click)", input: "RT" },
      { action: "Move between answers (arrow keys)", input: "D-pad" },
      { action: "Confirm (Enter)", input: "A" },
      { action: "Close a dialog (Esc)", input: "B" },
    ],
  },
  "world-of-sea-battle": {
    mode: "manual",
    notes: "Start with steering and a single cannon shot. Keep the number keys handy for changing ammunition and the keyboard nearby for chat.",
    bindings: [
      { action: "Sail and steer (WASD)", input: "Left stick" },
      { action: "Look around (mouse)", input: "Right stick" },
      { action: "Fire one cannon (right click)", input: "RT" },
      { action: "Spyglass (E)", input: "LT" },
      { action: "Interact (Space)", input: "A" },
      { action: "Repair at sea (R)", input: "X" },
      { action: "World map (M)", input: "View" },
    ],
  },
  "eden-daoc-net-fight-for-your-realm": {
    mode: "manual",
    notes: "Type /keyboard to check your character's bindings first. Hold LT while moving the right stick to steer. Keep your quickbars and chat on the keyboard.",
    bindings: [
      { action: "Move and turn (WASD)", input: "Left stick" },
      { action: "Pointer (mouse)", input: "Right stick" },
      { action: "Steer with the mouse (hold right click)", input: "LT" },
      { action: "Select (left click)", input: "RT" },
      { action: "Face target (F)", input: "X" },
      { action: "Jump (Space)", input: "A" },
      { action: "Sprint (V)", input: "B" },
    ],
  },
  "steel-legions": {
    mode: "manual",
    notes: "Point at a destination and squeeze RT to send your tank there. To pick up a mission, hover over HQ and select Start Mission.",
    bindings: [
      { action: "Move the pointer (mouse)", input: "Right stick" },
      { action: "Drive or select (left click)", input: "RT" },
      { action: "Show map and mission objectives (M)", input: "Y" },
    ],
  },
  "grand-prix-racing-online-a-free-online-f1-manager-game": {
    mode: "manual",
    notes: "In a desktop browser, scroll between the setup and strategy sections with the bumpers. Keep the keyboard handy for entering fuel amounts and setup values.",
    bindings: [
      { action: "Point at a strategy field (mouse)", input: "Right stick" },
      { action: "Select a field (left click)", input: "RT" },
      { action: "Scroll up (wheel up)", input: "LB" },
      { action: "Scroll down (wheel down)", input: "RB" },
      { action: "Advance to the next field (Tab)", input: "A" },
    ],
  },
  "tribes-games": {
    mode: "manual",
    notes: "For Starsiege: Tribes, put jump and jets on separate buttons so you can aim through takeoff. Bind movement to the keys in your own player configuration. Keep text chat on the keyboard.",
    bindings: [
      { action: "Aim (mouse)", input: "Right stick" },
      { action: "Jetpack (right click)", input: "LT" },
      { action: "Jump (Space)", input: "LB" },
      { action: "Voice menu (V)", input: "Y" },
      { action: "Observer options (Tab)", input: "View" },
    ],
  },
  "mekorama": {
    mode: "touch",
    notes: "Tap the tile where you want the robot to walk. Drag the scenery to see around a corner, then pinch to zoom in before dragging a puzzle piece.",
    bindings: [],
  },
  "super-nova-strike": {
    mode: "touch",
    notes: "Try Relative steering if your finger covers the ship. Drag from an empty part of the screen to move it. In Flight Options, switch to Direct to steer toward your fingertip instead.",
    bindings: [],
  },
  "top-eleven-be-a-football-manager": {
    mode: "touch",
    notes: "Open Squad and drag a player to a new position on the pitch. During a live match, open Formation and drag a substitute onto the player you want to take off.",
    bindings: [],
  },
  "heavy-gear-ii": {
    mode: "setup",
    sourceUrl: "https://studiographene.dev/hg2-redux-release-notes",
    notes: "Redux V1.01 adds native gamepad input. In Game Options open Control Config, then Controller. Assign the two sticks separately and check the button modifiers before saving.",
    bindings: [
      { action: "Move and steer", input: "Left stick" },
      { action: "Aim", input: "Right stick" },
      { action: "Fire weapon", input: "RT" },
      { action: "Cycle weapon", input: "RB" },
      { action: "Nearest enemy", input: "LB" },
      { action: "Toggle wheels", input: "A" },
      { action: "Full stop", input: "B" },
      { action: "Jump", input: "X" },
      { action: "Toggle radar", input: "Y" },
    ],
  },
  "heavy-gear": {
    mode: "manual",
    sourceUrl: "https://studiographene.dev/heavy-gear-downloads",
    notes: "HG1 Redux V1. Map each direction separately. Practice stopping before you switch to skating.",
    bindings: [
      { action: "Steer", input: "Left stick → arrows" },
      { action: "Torso left / right", input: "LB / RB → comma / period" },
      { action: "Stop / full throttle", input: "B / Y → 1 / 0" },
      { action: "Skate", input: "A → W" },
      { action: "Fire", input: "RT → Space" },
      { action: "Nearest enemy", input: "X → E" },
      { action: "Camera", input: "D-pad up → C" },
      { action: "Mission menu", input: "Menu → Esc" },
    ],
  },
  "mechwarrior-3": {
    mode: "manual",
    sourceUrl: "https://www.mogelpower.de/keycards/Mechwarrior_3_Keycard.pdf",
    notes: "Original PC version only. Leave the number row available for fine throttle control. UnMech3 uses its own controls.",
    bindings: [
      { action: "Steer", input: "Left stick → arrows" },
      { action: "Twist torso", input: "LB / RB → comma / period" },
      { action: "Target", input: "X → Q" },
      { action: "Zoom", input: "LT → Numpad 0" },
      { action: "Flush coolant", input: "Y → F" },
      { action: "Toggle power", input: "D-pad down → S" },
    ],
  },
  "albion-online": {
    mode: "setup",
    notes: "Choose the gamepad interface before leaving town. Test target selection on a resource node, then on a creature. Keep a keyboard nearby for chat.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Target", input: "Right stick" },
      { action: "Interact", input: "A" },
      { action: "Basic attack", input: "X" },
      { action: "Weapon abilities", input: "RT / RB / Y" },
      { action: "Mount", input: "D-pad up" },
      { action: "Map", input: "View" },
    ],
  },
  "bombanana": {
    mode: "setup",
    notes: "Use the developer's Steam Input layout for your pad. Check the action prompts before joining a round.",
    bindings: [
      { action: "Interact", input: "RT" },
      { action: "Zoom", input: "LT" },
      { action: "Emote wheel", input: "Hold Y" },
    ],
  },
  "caesar-iv": {
    mode: "manual",
    notes: "In the Windows city view, move the cursor with the right stick. Hold LT while moving it to rotate or tilt the camera. Tap Y to get back to the default view.",
    bindings: [
      { input: "Left stick", action: "Pan across the city (WASD)" },
      { input: "Right stick", action: "Move the pointer (mouse)" },
      { input: "RT", action: "Select or place a building (left click)" },
      { input: "LT", action: "Hold to rotate or tilt (right mouse button)" },
      { input: "LB / RB", action: "Zoom out or in (mouse wheel down / up)" },
      { input: "Y", action: "Reset the camera (Home)" },
      { input: "B", action: "Leave the current overlay (Space)" },
    ],
  },
  "castlevania-simons-destiny": {
    mode: "setup",
    notes: "Use the GZDoom controls menu to assign movement and actions, including the mod's own attacks. Enable joystick input first. Check the jump binding before crossing the first gap.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Look", input: "Right stick" },
      { action: "Whip", input: "RT" },
      { action: "Secondary attack", input: "LT" },
      { action: "Jump", input: "A" },
      { action: "Use", input: "X" },
      { action: "Recover after death", input: "Space on keyboard" },
      { action: "Load menu", input: "Esc on keyboard" },
    ],
  },
  "city-of-heroes-homecoming": {
    mode: "setup",
    notes: "Open Options → Controls → Game Controller and select the connected device. Set up powers separately for each character. Chat still uses the keyboard.",
    bindings: [
      { action: "Move and strafe", input: "Left stick" },
      { action: "Turn", input: "Right stick" },
      { action: "Jump or fly up", input: "A" },
      { action: "Descend", input: "B" },
      { action: "Follow target", input: "Y" },
      { action: "First two powers", input: "RT / LT" },
    ],
  },
  "cossacks-anthology": {
    mode: "manual",
    notes: "Hold RT and drag the pointer around a regiment, then use LT to issue an order. Hold LB while pressing X to find idle peasants. Each button maps to one mouse or keyboard input.",
    bindings: [
      { input: "Right stick", action: "Move the pointer or scroll at the screen edge (mouse)" },
      { input: "RT", action: "Select or drag a box (left mouse button)" },
      { input: "LT", action: "Issue an order (right click)" },
      { input: "A", action: "Center the view on the selection (Space)" },
      { input: "Y", action: "Toggle transparent buildings (O)" },
      { input: "LB", action: "Hold the shortcut modifier (Ctrl)" },
      { input: "X", action: "Idle peasants with the modifier held (P)" },
      { input: "B", action: "All buildings with the modifier held (B)" },
    ],
  },
  "crimzon-clover-world-ignition": {
    mode: "setup",
    notes: "Open Key Settings before starting a credit. Pick your shooting and lock buttons so you can hold both at once. Check the game prompts for menu confirmation.",
    bindings: [
      { action: "Move", input: "D-pad" },
      { action: "Shot", input: "X" },
      { action: "Lock", input: "RT" },
      { action: "Break", input: "A" },
      { action: "Pause", input: "Start" },
    ],
  },
  "dont-starve-together": {
    mode: "setup",
    notes: "Select the pad in the game's settings. Use the prompts for crafting and splitting stacks. Keyboard chat is separate.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Attack", input: "X" },
      { action: "Interact", input: "A" },
      { action: "Inspect", input: "Y" },
      { action: "Rotate camera", input: "LB / RB" },
      { action: "Map", input: "View" },
      { action: "Menu", input: "Start" },
    ],
  },
  "double-dragon-trilogy": {
    mode: "setup",
    notes: "Connect both pads before starting local co-op. Set each player separately and check the input screen again when you switch games in the trilogy.",
    bindings: [
      { action: "Move", input: "D-pad" },
      { action: "Punch", input: "X" },
      { action: "Kick", input: "B" },
      { action: "Jump", input: "A" },
      { action: "Start", input: "Start" },
    ],
  },
  "dr-langeskov-the-tiger-and-the-terribly-cursed-emerald-a-whirlwind-heist": {
    mode: "setup",
    notes: "Connect an Xbox-compatible pad before launching. Check sensitivity before walking through the first door. Keep a mouse handy for prompts that do not switch.",
    bindings: [
      { action: "Walk", input: "Left stick" },
      { action: "Look", input: "Right stick" },
      { action: "Interact", input: "RT" },
      { action: "Pause", input: "Start" },
    ],
  },
  "enlisted": {
    mode: "setup",
    notes: "Use the infantry preset first. Vehicles and aircraft have their own axes. Check prone and crouch separately before deploying.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Aim", input: "Right stick" },
      { action: "Fire", input: "RT" },
      { action: "Aim down sights", input: "LT" },
      { action: "Jump", input: "A" },
      { action: "Crouch", input: "B" },
      { action: "Reload", input: "X" },
      { action: "Interact", input: "Y" },
      { action: "Change soldier", input: "D-pad up" },
    ],
  },
  "factorio": {
    mode: "native",
    notes: "Nintendo button labels from the Factorio guide. Select Controller in Settings → Controls and follow the displayed glyphs on Xbox or PlayStation pads.",
    sourceUrl: "https://wiki.factorio.com/Controls",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Look", input: "Right stick" },
      { action: "Toggle free cursor", input: "Press right stick" },
      { action: "Character screen", input: "X" },
      { action: "Build or open", input: "A" },
      { action: "Mine", input: "Y" },
      { action: "Pick under cursor", input: "B" },
      { action: "Rotate clockwise", input: "D-pad right" },
      { action: "Rotate counterclockwise", input: "D-pad left" },
    ],
  },
  "fallout-4-game-of-the-year-edition": {
    mode: "native",
    notes: "Xbox layout. Enable controller input in Settings. Workshop mode changes what the triggers and face buttons do.",
    sourceUrl: "https://assets.ctfassets.net/rporu91m20dc/1S0ucCLJvWISW46QkOwC0S/bf8e90962701acda5f785ee00663cefd/manual_fallout4_xbo_en-us.pdf#page=3",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Sprint", input: "Press left stick" },
      { action: "Look", input: "Right stick" },
      { action: "Aim or block", input: "LT" },
      { action: "Attack", input: "RT" },
      { action: "V.A.T.S.", input: "LB" },
      { action: "Jump", input: "Y" },
      { action: "Reload or ready", input: "X" },
      { action: "Pip-Boy", input: "B" },
      { action: "Activate", input: "A" },
      { action: "Favorites", input: "D-pad" },
    ],
  },
  "freedoom": {
    mode: "setup",
    notes: "Use the bindings menu in the source port you actually launch. GZDoom and Zandronum keep separate settings. Calibrate turning before changing sensitivity.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Turn", input: "Right stick" },
      { action: "Fire", input: "RT" },
      { action: "Run", input: "LT" },
      { action: "Use or open", input: "A" },
      { action: "Change weapon", input: "LB / RB" },
      { action: "Automap", input: "View" },
    ],
  },
  "ironwolf": {
    mode: "setup",
    notes: "For the non-VR edition. Pick the pad in the game and test grabbing and releasing a control before diving. VR motion controllers use different prompts.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Look", input: "Right stick" },
      { action: "Show pointer", input: "Hold LT" },
      { action: "Grab or interact", input: "RT" },
      { action: "Menu", input: "Start" },
    ],
  },
  "little-fighter-2-official-website": {
    mode: "setup",
    notes: "In LF2's control configuration select the correct player and joystick. Use three separate buttons so you can enter directional combos while holding Defend.",
    bindings: [
      { action: "Move", input: "D-pad" },
      { action: "Defend", input: "LB" },
      { action: "Jump", input: "A" },
      { action: "Attack", input: "X" },
    ],
  },
  "lovers-in-a-dangerous-spacetime": {
    mode: "setup",
    notes: "Assign one pad to each crew member before boarding. Test entering and leaving a station before the first encounter.",
    bindings: [
      { action: "Move or aim station", input: "Left stick" },
      { action: "Jump", input: "A" },
      { action: "Use station or fire", input: "X" },
      { action: "Leave station", input: "B" },
      { action: "Command space-pet in solo", input: "Y" },
    ],
  },
  "marvel-rivals": {
    mode: "setup",
    notes: "Start with the game's controller settings in the practice range. Check each hero's ability overrides separately. Avoid running a second input translator.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Aim", input: "Right stick" },
      { action: "Primary", input: "RT" },
      { action: "Secondary", input: "LT" },
      { action: "Jump", input: "A" },
      { action: "Reload", input: "X" },
      { action: "Abilities", input: "LB / RB" },
      { action: "Ultimate", input: "Y" },
      { action: "Melee", input: "Right stick click" },
    ],
  },
  "necesse": {
    mode: "setup",
    notes: "Use the native controller interface. Try opening a chest and moving a single stack before mapping shortcuts. Menu navigation differs from combat.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Aim", input: "Right stick" },
      { action: "Attack or use", input: "RT" },
      { action: "Interact or place", input: "LT" },
      { action: "Inventory", input: "Y" },
      { action: "Cycle hotbar", input: "LB / RB" },
      { action: "Map", input: "View" },
      { action: "Sprint", input: "Left stick click" },
    ],
  },
  "openarena": {
    mode: "writer",
    notes: "PlayBound writes these joystick commands to baseoa/q3config.cfg for a standard pad. If the game already has custom binds, check Setup → Controls. JOY numbering can differ by driver.",
    bindings: [
      { action: "Move and strafe", input: "Left stick" },
      { action: "Attack", input: "A / Cross (JOY1)" },
      { action: "Jump", input: "B / Circle (JOY2)" },
      { action: "Previous weapon", input: "LB (JOY5)" },
      { action: "Next weapon", input: "RB (JOY6)" },
      { action: "Scores", input: "View (JOY9)" },
      { action: "Menu", input: "Start (JOY10)" },
    ],
  },
  "palia": {
    mode: "setup",
    notes: "Check the active gamepad layout before collecting resources. Test equipping a tool and putting it away. Some text fields still need the keyboard.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Camera", input: "Right stick" },
      { action: "Jump or climb", input: "A" },
      { action: "Interact", input: "X" },
      { action: "Use tool", input: "RT" },
      { action: "Tool wheel", input: "LB" },
      { action: "Map", input: "View" },
    ],
  },
  "planetside-2": {
    mode: "setup",
    notes: "Partial PC joystick input. Enable Joystick in Settings and assign infantry actions first. Keep the keyboard and mouse for terminals, chat and any unbound actions.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Look", input: "Right stick" },
      { action: "Fire", input: "RT" },
      { action: "Aim", input: "LT" },
      { action: "Jump", input: "A" },
      { action: "Reload", input: "X" },
      { action: "Class ability", input: "RB" },
      { action: "Spot", input: "LB" },
      { action: "Use terminal", input: "Y" },
    ],
  },
  "pokemmo": {
    mode: "setup",
    notes: "Open Settings → Control → Gamepad. Select the active pad and check Confirm and Back before entering a battle.",
    bindings: [
      { action: "Walk", input: "D-pad" },
      { action: "Confirm or interact", input: "A" },
      { action: "Cancel", input: "B" },
      { action: "Menu", input: "Start" },
    ],
  },
  "pokemon-blaze-online": {
    mode: "setup",
    notes: "Select the controller in Settings → Controls and bind walking first. Keep a mouse available for the quick-use wheel and side-panel shortcuts.",
    bindings: [
      { action: "Walk", input: "D-pad" },
      { action: "Confirm", input: "A" },
      { action: "Cancel", input: "B" },
      { action: "Menu", input: "Start" },
    ],
  },
  "quake-ii-enhanced": {
    mode: "setup",
    notes: "For Quake II Enhanced. Check the controller menu before starting. The 1997 executable and RTX edition do not share this preset.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Aim", input: "Right stick" },
      { action: "Fire", input: "RT" },
      { action: "Jump", input: "A" },
      { action: "Crouch", input: "B" },
      { action: "Inventory", input: "View" },
      { action: "Use item", input: "X" },
      { action: "Cycle weapons", input: "LB / RB" },
    ],
  },
  "regular-human-basketball": {
    mode: "setup",
    notes: "Join each player with a separate controller. Walk to the controls inside the robot to operate it. Each player needs one set of directions.",
    bindings: [
      { action: "Move left or right", input: "Left stick horizontal" },
      { action: "Up or down", input: "Left stick vertical" },
    ],
  },
  "resident-evil": {
    mode: "setup",
    notes: "For the GOG original. Choose the pad in the control options. Keep Ready weapon and Attack on separate buttons so you can hold one while pressing the other. Fan editions have separate input settings.",
    bindings: [
      { action: "Walk and turn", input: "D-pad" },
      { action: "Run", input: "B" },
      { action: "Check or confirm", input: "A" },
      { action: "Ready weapon", input: "Hold RT" },
      { action: "Attack", input: "Hold RT and press A" },
      { action: "Status or cancel", input: "Y" },
      { action: "Pause", input: "Start" },
    ],
  },
  "srb2": {
    mode: "setup",
    notes: "Pick the FPS or Platform preset before assigning buttons. Test centering the camera after switching presets.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Turn", input: "Right stick" },
      { action: "Jump", input: "A" },
      { action: "Spin", input: "X" },
      { action: "Center view", input: "RB" },
      { action: "Menu", input: "Start" },
    ],
  },
  "sephiria": {
    mode: "setup",
    notes: "Use the game's controller prompts as your starting point. Test the dodge and attack combination in a quiet room. Check potion selection before a boss.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Aim", input: "Right stick" },
      { action: "Attack", input: "X" },
      { action: "Dodge", input: "B" },
      { action: "Interact", input: "A" },
      { action: "Potion", input: "D-pad up" },
      { action: "Menu", input: "Start" },
    ],
  },
  "star-trek-online": {
    mode: "setup",
    notes: "Partial PC layout. Set ground and space actions separately. Keep the keyboard for tray slots beyond the first few, chat and menu shortcuts.",
    bindings: [
      { action: "Move or steer", input: "Left stick" },
      { action: "Camera", input: "Right stick" },
      { action: "Jump or full impulse", input: "A" },
      { action: "Interact", input: "X" },
      { action: "Fire weapons", input: "RT" },
      { action: "Nearest enemy", input: "RB" },
      { action: "Map", input: "View" },
    ],
  },
  "team-fortress-2": {
    mode: "setup",
    notes: "Start with the game's Steam Input layout. Check your class actions after switching classes. The Engineer and Spy have extra menus.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Look", input: "Right stick" },
      { action: "Primary fire", input: "RT" },
      { action: "Secondary fire", input: "LT" },
      { action: "Jump", input: "A" },
      { action: "Crouch", input: "B" },
      { action: "Reload", input: "X" },
      { action: "Change weapon", input: "Y" },
      { action: "Call Medic", input: "D-pad up" },
      { action: "Scores", input: "View" },
    ],
  },
  "terraria": {
    mode: "setup",
    notes: "Use the controller bindings screen to set the gameplay and inventory layouts separately. Check grapple and jump while moving before exploring a cave.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Aim", input: "Right stick" },
      { action: "Jump or fly", input: "A" },
      { action: "Use tool", input: "RT" },
      { action: "Grapple", input: "LT" },
      { action: "Interact", input: "B" },
      { action: "Inventory", input: "Y" },
      { action: "Cycle hotbar", input: "LB / RB" },
      { action: "Quick heal", input: "D-pad up" },
    ],
  },
  "daggerfall": {
    mode: "setup",
    notes: "Daggerfall Unity only. Select the pad in Unity's input settings. If the view spins at rest, check for a second virtual controller. The original DOS game uses keyboard and mouse.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Look or point", input: "Right stick" },
      { action: "Attack", input: "RT" },
      { action: "Activate", input: "A" },
      { action: "Jump", input: "Y" },
      { action: "Crouch", input: "B" },
      { action: "Inventory", input: "View" },
    ],
  },
  "the-elder-scrolls-v-skyrim-special-edition": {
    mode: "native",
    notes: "Standard Xbox gameplay layout. Favorites and menus have separate prompts. The right trigger operates the right hand even when dual wielding.",
    sourceUrl: "https://en.uesp.net/wiki/Skyrim:Controls",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Look", input: "Right stick" },
      { action: "Right hand", input: "RT" },
      { action: "Left hand", input: "LT" },
      { action: "Sprint", input: "LB" },
      { action: "Shout or power", input: "RB" },
      { action: "Activate", input: "A" },
      { action: "Jump", input: "Y" },
      { action: "Ready or sheath", input: "X" },
      { action: "Character menu", input: "B" },
      { action: "Sneak", input: "Left stick click" },
      { action: "Favorites", input: "D-pad up or down" },
    ],
  },
  "lord-of-the-rings-online": {
    mode: "setup",
    notes: "Partial PC layout. Check the bindings panel for supported inputs. Use the keyboard for chat and extra quickslots. This layout covers navigation and the first four actions.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Camera", input: "Right stick" },
      { action: "Jump", input: "A" },
      { action: "Use", input: "X" },
      { action: "Nearest foe", input: "RB" },
      { action: "Quickslots 1 to 4", input: "D-pad" },
      { action: "Inventory", input: "Y" },
      { action: "Map", input: "View" },
    ],
  },
  "the-spike-cross": {
    mode: "setup",
    notes: "Assign the pad to your player before the first serve. Keep receive and spike on different buttons so a dive does not turn into a swing.",
    bindings: [
      { action: "Move", input: "Left stick horizontal" },
      { action: "Jump", input: "A" },
      { action: "Receive or dive", input: "X" },
      { action: "Set", input: "Y" },
      { action: "Spike or serve", input: "B" },
      { action: "Pause", input: "Start" },
    ],
  },
  "the-ur-quan-masters": {
    mode: "setup",
    notes: "Enable joystick input and configure the player template. Assign both weapons independently, then select that template for your ship.",
    bindings: [
      { action: "Steer left or right", input: "D-pad left or right" },
      { action: "Thrust", input: "D-pad up" },
      { action: "Primary weapon", input: "A" },
      { action: "Special weapon", input: "B" },
      { action: "Confirm", input: "X" },
      { action: "Menu", input: "Start" },
    ],
  },
  "rainbow-six-siege": {
    mode: "setup",
    notes: "Start in the game's controller settings. Set stick dead zones before changing aim sensitivity. Check both lean directions while aiming.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Look", input: "Right stick" },
      { action: "Fire", input: "RT" },
      { action: "Aim", input: "LT" },
      { action: "Lean while aiming", input: "Left or right stick click" },
      { action: "Crouch or prone", input: "B" },
      { action: "Reload or use", input: "X" },
      { action: "Gadgets", input: "LB / RB" },
    ],
  },
  "unfortunate-spacemen": {
    mode: "setup",
    notes: "Partial Xbox layout. Test the gear wheel, shove and interaction controls in a private session. Keep the keyboard available for text and voice chat.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Look", input: "Right stick" },
      { action: "Attack", input: "RT" },
      { action: "Aim", input: "LT" },
      { action: "Jump", input: "A" },
      { action: "Crouch", input: "B" },
      { action: "Use", input: "X" },
      { action: "Shove", input: "RB" },
      { action: "Objectives", input: "View" },
      { action: "Sprint", input: "Left stick click" },
    ],
  },
  "unvanquished": {
    mode: "writer",
    notes: "PlayBound's joystick configuration for a standard pad. Enable joystick input and check the bindings after launch. The Daemon client can use different button numbering. Use keyboard shortcuts for build and team menus.",
    bindings: [
      { action: "Move and strafe", input: "Left stick" },
      { action: "Attack", input: "JOY1" },
      { action: "Jump", input: "JOY2" },
      { action: "Previous weapon", input: "JOY5" },
      { action: "Next weapon", input: "JOY6" },
      { action: "Scores", input: "JOY9" },
      { action: "Menu", input: "JOY10" },
    ],
  },
  "war-thunder": {
    mode: "setup",
    notes: "Choose a vehicle type in the controls wizard first. Assign steering and camera independently. Save separate aircraft and tank layouts before experimenting with invert-axis settings.",
    bindings: [
      { action: "Steer or roll", input: "Left stick horizontal" },
      { action: "Throttle", input: "Left stick vertical" },
      { action: "Look", input: "Right stick" },
      { action: "Primary fire", input: "RT" },
      { action: "Secondary fire", input: "RB" },
      { action: "Zoom", input: "LT" },
      { action: "Change view", input: "Y" },
      { action: "Repair", input: "X" },
    ],
  },
  "wendyquest-legend-of-the-four-corner-stones": {
    mode: "setup",
    notes: "Use the desktop game's prompts for button names. The mobile meter uses taps instead. Check the timing of the power and accuracy inputs before your next round.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Confirm power", input: "A" },
      { action: "Confirm accuracy", input: "A" },
      { action: "Menu", input: "Start" },
    ],
  },
  "wolfenstein-enemy-territory": {
    mode: "writer",
    notes: "PlayBound's standard joystick configuration for etmain/etconfig.cfg. Check JOY numbering on your system. Bind activate, reload and class tools separately in the game. Servers may impose additional restrictions.",
    bindings: [
      { action: "Move and strafe", input: "Left stick" },
      { action: "Attack", input: "JOY1" },
      { action: "Jump", input: "JOY2" },
      { action: "Previous weapon", input: "JOY5" },
      { action: "Next weapon", input: "JOY6" },
      { action: "Scores", input: "JOY9" },
      { action: "Menu", input: "JOY10" },
    ],
  },
  "assaultcube": {
    mode: "manual",
    notes: "Use the original PC commands for an allowed one-to-one layout. Weapon slots beyond the first four stay on the keyboard.",
    bindings: [
      { action: "Move (WASD)", input: "Left stick" },
      { action: "Look (mouse)", input: "Right stick" },
      { action: "Fire (left click)", input: "RT" },
      { action: "Scope (right click)", input: "LT" },
      { action: "Jump (Space)", input: "A" },
      { action: "Crouch (Ctrl)", input: "B" },
      { action: "Reload (R)", input: "X" },
      { action: "Scores (Tab)", input: "View" },
      { action: "Weapon slots 1 to 4", input: "D-pad" },
    ],
  },
  "cry-of-fear": {
    mode: "manual",
    notes: "Keep the flashlight and inventory accessible while moving. In co-op leave chat on the keyboard.",
    bindings: [
      { action: "Move (WASD)", input: "Left stick" },
      { action: "Look (mouse)", input: "Right stick" },
      { action: "Fire (left click)", input: "RT" },
      { action: "Aim (right click)", input: "LT" },
      { action: "Jump (Space)", input: "A" },
      { action: "Crouch (Ctrl)", input: "B" },
      { action: "Use (E)", input: "Y" },
      { action: "Reload (R)", input: "X" },
      { action: "Flashlight (F)", input: "RB" },
      { action: "Inventory (Tab)", input: "View" },
      { action: "Sprint (Shift)", input: "Left stick click" },
    ],
  },
  "everquest": {
    mode: "manual",
    notes: "Keep a keyboard for chat and commands. Bind each hotbutton separately. Hold LT while moving the right stick to look around.",
    bindings: [
      { action: "Move (WASD)", input: "Left stick" },
      { action: "Pointer (mouse)", input: "Right stick" },
      { action: "Mouselook (right click)", input: "LT" },
      { action: "Select (left click)", input: "RT" },
      { action: "Jump (Space)", input: "A" },
      { action: "Consider (C)", input: "Y" },
      { action: "Attack (Q)", input: "X" },
      { action: "Hotbuttons 1 to 4", input: "D-pad" },
      { action: "Inventory (I)", input: "View" },
    ],
  },
  "f-e-a-r-platinum": {
    mode: "manual",
    notes: "For the original PC campaign. Check your own key assignments after installing an expansion. Slow motion is a single-player action.",
    bindings: [
      { action: "Move (WASD)", input: "Left stick" },
      { action: "Look (mouse)", input: "Right stick" },
      { action: "Fire (left click)", input: "RT" },
      { action: "Jump (Space)", input: "A" },
      { action: "Reload (R)", input: "X" },
      { action: "Menu (Esc)", input: "Start" },
      { action: "Melee (right click)", input: "LT" },
      { action: "Slow motion (Ctrl)", input: "LB" },
      { action: "Use (F)", input: "Y" },
      { action: "Crouch (C)", input: "B" },
      { action: "Aim (Shift)", input: "RB" },
      { action: "Flashlight (X)", input: "D-pad up" },
      { action: "Medkit (Z)", input: "D-pad down" },
    ],
  },
  "fistful-of-frags": {
    mode: "manual",
    notes: "Keep the right trigger for the primary attack. Hold the left trigger to fan a compatible revolver or charge a melee throw.",
    bindings: [
      { action: "Move (WASD)", input: "Left stick" },
      { action: "Look (mouse)", input: "Right stick" },
      { action: "Attack (left click)", input: "RT" },
      { action: "Secondary (right click)", input: "LT" },
      { action: "Kick (middle click)", input: "RB" },
      { action: "Jump (Space)", input: "A" },
      { action: "Drop (V)", input: "Y" },
    ],
  },
  "free-online-party-games-to-play-in-your-browser-with-friends-gaming-couch": {
    mode: "touch",
    notes: "Players use phones as controllers. Join on each phone and use the touch layout for the selected minigame. Cloudburst Volley's cannon fires when you release the control.",
    bindings: [],
  },
  "guild-wars-2": {
    mode: "manual",
    notes: "Keep the remaining skills, text chat and inventory management on the keyboard. Use a separate button for each skill.",
    bindings: [
      { action: "Move (WASD)", input: "Left stick" },
      { action: "Pointer (mouse)", input: "Right stick" },
      { action: "Select (left click)", input: "RT" },
      { action: "Turn (right click)", input: "LT" },
      { action: "Dodge (V)", input: "B" },
      { action: "Interact (F)", input: "A" },
      { action: "Weapon skills 1 to 4", input: "D-pad" },
      { action: "Skill 5", input: "RB" },
      { action: "Inventory (I)", input: "Y" },
      { action: "Map (M)", input: "View" },
    ],
  },
  "hearthstone": {
    mode: "manual",
    notes: "Move the pointer to the card before holding RT. Drag it to the board and release. Point to End Turn before clicking so the turn cannot end with a stray shortcut.",
    bindings: [
      { action: "Pointer (mouse)", input: "Right stick" },
      { action: "Select or drag (left click)", input: "RT" },
      { action: "Inspect (right click)", input: "LT" },
      { action: "Menu (Esc)", input: "Start" },
    ],
  },
  "league-of-legends": {
    mode: "keyboard",
    notes: "PC layout. Use the mouse for movement and targeting and the keyboard for abilities. Mobile controls belong to Wild Rift. PlayBound does not send synthetic inputs to this client.",
    bindings: [],
  },
  "wild-rift": {
    mode: "touch",
    notes: "Use the left virtual stick for movement and drag an ability button to aim. Emulator mappings are device settings and do not imply native gamepad input.",
    bindings: [],
  },
  "marvel-snap": {
    mode: "manual",
    notes: "Hold RT to drag a card and release over its destination. Keep Snap and End Turn as deliberate pointer clicks.",
    bindings: [
      { action: "Pointer (mouse)", input: "Right stick" },
      { action: "Click or drag (left click)", input: "RT" },
      { action: "Inspect (right click)", input: "LT" },
      { action: "Scroll collection (mouse wheel)", input: "D-pad up or down" },
    ],
  },
  "no-more-room-in-hell": {
    mode: "manual",
    notes: "Keep reload and ammo check on the same button. Hold it to check ammunition. Use the keyboard for voice and text.",
    bindings: [
      { action: "Move (WASD)", input: "Left stick" },
      { action: "Look (mouse)", input: "Right stick" },
      { action: "Use (left click)", input: "RT" },
      { action: "Aim (right click)", input: "LT" },
      { action: "Jump (Space)", input: "A" },
      { action: "Duck (Ctrl)", input: "B" },
      { action: "Shove (V)", input: "RB" },
      { action: "Reload (R)", input: "X" },
      { action: "Previous weapon (Q)", input: "Y" },
      { action: "Sprint (Shift)", input: "Left stick click" },
      { action: "Gear wheel (1)", input: "D-pad up" },
    ],
  },
  "no-one-lives-forever-browser": {
    mode: "native",
    notes: "Click the browser game to give it focus and press a face button. The browser must detect a standard gamepad. This applies only to the WebGL port.",
    bindings: [
      { action: "Move", input: "Left stick" },
      { action: "Turn", input: "Right stick" },
      { action: "Shoot", input: "A / RT / RB" },
      { action: "Use", input: "B / LT" },
      { action: "Sprint", input: "LB" },
    ],
  },
  "old-school-runescape": {
    mode: "manual",
    notes: "Use a single physical press per click, with no repeats. Keep chat and account entry on the keyboard. Check the current client rules before changing inputs.",
    bindings: [
      { action: "Pointer (mouse)", input: "Right stick" },
      { action: "Walk or select (left click)", input: "RT" },
      { action: "Context menu (right click)", input: "LT" },
      { action: "Rotate camera (arrow keys)", input: "Left stick" },
      { action: "Zoom (mouse wheel)", input: "D-pad up or down" },
    ],
  },
  "privateer-gemini-gold": {
    mode: "flightstick",
    notes: "PlayBound can enable the shipped joystick configuration. Calibrate the axes first. Check the third axis in vegastrike.config or geminigold.config before flying.",
    bindings: [
      { action: "Yaw", input: "Stick X" },
      { action: "Pitch", input: "Stick Y" },
      { action: "Throttle", input: "Calibrated Z axis" },
      { action: "Guns", input: "Trigger" },
      { action: "Missile", input: "Secondary button" },
      { action: "Target hostile", input: "Hat up" },
      { action: "Navigation", input: "Hat down" },
    ],
  },
  "richard-burns-rally-rally-sim-fans": {
    mode: "wheel",
    notes: "Use the RallySimFans controller options to assign each axis separately. Press and release each pedal before setting dead zones. Save a separate profile for your wheel.",
    bindings: [
      { action: "Steer", input: "Wheel axis" },
      { action: "Accelerate", input: "Throttle pedal" },
      { action: "Brake", input: "Brake pedal" },
      { action: "Clutch", input: "Clutch pedal if fitted" },
      { action: "Shift up", input: "Right paddle" },
      { action: "Shift down", input: "Left paddle" },
      { action: "Handbrake", input: "Lever or spare button" },
    ],
  },
  "ryzom": {
    mode: "manual",
    notes: "Put the first four actions on the D-pad. Keep the rest of the action bar and chat on the keyboard.",
    bindings: [
      { action: "Move (WASD)", input: "Left stick" },
      { action: "Pointer (mouse)", input: "Right stick" },
      { action: "Select (left click)", input: "RT" },
      { action: "Look (right click)", input: "LT" },
      { action: "Jump (Space)", input: "A" },
      { action: "Run (Shift)", input: "Left stick click" },
      { action: "Nearest target (Tab)", input: "RB" },
      { action: "Actions 1 to 4", input: "D-pad" },
      { action: "Inventory (I)", input: "Y" },
      { action: "Map (M)", input: "View" },
    ],
  },
  "star-wars-galaxies": {
    mode: "manual",
    notes: "Use the first toolbar row for frequently used skills. Leave chat and the remaining slots on the keyboard.",
    bindings: [
      { action: "Move (WASD)", input: "Left stick" },
      { action: "Pointer (mouse)", input: "Right stick" },
      { action: "Select (left click)", input: "RT" },
      { action: "Jump (Space)", input: "A" },
      { action: "Nearest enemy (Tab)", input: "RB" },
      { action: "Inventory (I)", input: "Y" },
      { action: "Map (M)", input: "View" },
      { action: "Toolbar F1 to F4", input: "D-pad" },
    ],
  },
  "star-wars-fate-of-the-galaxy": {
    mode: "flightstick",
    notes: "Use the Joy-0 preset in Customize Controls. Press F2 in flight to check the selected device. Hat and button numbers vary by model.",
    bindings: [],
  },
  "star-wars-the-old-republic": {
    mode: "manual",
    notes: "Use four separate quickbar keys. Target with RB, then press LT to interact. Leave the remaining quickbar and chat on the keyboard.",
    bindings: [
      { action: "Move (WASD)", input: "Left stick" },
      { action: "Pointer (mouse)", input: "Right stick" },
      { action: "Select (left click)", input: "RT" },
      { action: "Interact (right click)", input: "LT" },
      { action: "Jump (Space)", input: "A" },
      { action: "Nearest enemy (Tab)", input: "RB" },
      { action: "Quickbar 1 to 4", input: "D-pad" },
      { action: "Inventory (I)", input: "Y" },
      { action: "Map (M)", input: "View" },
    ],
  },
  "starcraft": {
    mode: "manual",
    notes: "Use the right stick to point, hold RT to box units and use LT to give an order. Keep control groups and build shortcuts on the keyboard.",
    bindings: [
      { action: "Scroll (arrows)", input: "Left stick" },
      { action: "Pointer (mouse)", input: "Right stick" },
      { action: "Select (left click)", input: "RT" },
      { action: "Order (right click)", input: "LT" },
      { action: "Attack (A)", input: "X" },
      { action: "Stop (S)", input: "B" },
    ],
  },
  "umamusume-pretty-derby": {
    mode: "keyboard",
    notes: "On the Windows club screen, use WASD to move the selection and Space to confirm. Keep the mouse available for other screens. These shortcuts do not establish controller support.",
    bindings: [],
  },
  "valorant": {
    mode: "keyboard",
    notes: "For VALORANT on Windows use the game's keyboard and mouse options. The console controller layout is separate. PlayBound does not inject controller commands into this client.",
    bindings: [],
  },
};

export function withInputGuide(game: Game): Game {
  // The browser port was renamed. Never apply its layout to a PC release.
  const key = game.slug === "no-one-lives-forever" && game.browserPlayable &&
    /^https:\/\/playnolf\.com(?:\/|$)/i.test(game.website || "")
    ? "no-one-lives-forever-browser" : game.slug;
  const guide = Object.hasOwn(inputGuides, key) ? inputGuides[key] : undefined;
  if (!guide || game.controls?.guideMode) return game;
  const reference = guide.keyboard;
  if (!game.controls?.schemes?.length && !Object.hasOwn(pcPadGuides, game.slug) && !reference && guide.mode !== "vr") return game;
  const { mode, bindings } = guide;
  const existing = game.controls?.schemes ?? [];
  const pad = existing.find(b => b.scheme === "controller");
  if (pad?.bindings?.length || pad?.verified || pad?.supported === false) return game;
  const specialist = mode === "flightstick" || mode === "wheel" || mode === "vr";
  const external = mode === "manual" || mode === "keyboard" || mode === "touch" || specialist;
  const scheme = specialist ? mode : "controller";
  const prior = existing.find(b => b.scheme === scheme);
  if (prior?.supported === false) return game;
  if (mode === "touch" && !existing.some(b => b.scheme === "touch" && b.supported && b.bindings?.length)) return game;
  if (specialist && mode !== "vr" && !prior?.supported) return game;
  if (!external && game.hasControllerSupport === false) return game;
  const label = prior?.bindings?.length || mode === "vr" ? "Default layout" : mode === "manual" ? "Manual layout" : mode === "setup" || specialist ? "Suggested layout"
    : mode === "writer" ? "Launcher configuration" : "Default layout";
  const notes = mode === "manual"
    ? "Manual reference only. Use the keyboard or a permitted one-to-one layout. " + guide.notes
    : label === "Suggested layout" ? "Suggested assignments only. Check your game’s input settings and prompts. " + guide.notes
    : guide.notes;
  const block: ControlSchemeBlock = {
    ...prior, scheme, supported: specialist || !external, bindings: prior?.bindings?.length ? prior.bindings : bindings,
    notes: [notes, prior?.notes].filter(Boolean).join(" "),
    sourceUrl: guide.sourceUrl ?? prior?.sourceUrl,
    sourceLabel: guide.sourceUrl ? "Control reference" : prior?.sourceLabel,
    layout: label,
  };
  // Reference layouts must not enable the native gamepad option.
  const schemes = existing.filter(b => b.scheme !== scheme);
  if (reference && !schemes.some(s => s.scheme === "keyboard")) {
    schemes.push({
      scheme: "keyboard", supported: true, layout: reference.layout ?? "Default layout",
      notes: reference.notes, sourceUrl: reference.sourceUrl ?? guide.sourceUrl, sourceLabel: reference.label,
      bindings: reference.keys,
    });
  }
  let overall = game.controls?.notes;
  if (mode === "manual" || mode === "touch" || mode === "keyboard") {
    overall = [overall, notes].filter(Boolean).join(" ");
  } else {
    schemes.push(block);
  }
  return {
    ...game,
    hasControllerSupport: mode === "manual" || mode === "touch"
      ? (game.hasControllerSupport === false ? false : undefined)
      : !external,
    features: external ? (game.features ?? []).filter(f => !/^(?:playbound )?controller support$/i.test(f)) : game.features,
    controls: { ...game.controls, schemes, notes: overall, guideMode: mode, manualLayout: mode === "manual" ? bindings : undefined },
  };
}
