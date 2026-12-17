import type { Game } from "@/lib/data/types";
import type { ControlBinding, ControlSchemeBlock } from "./types";

type Guide = {
  mode: "setup" | "native" | "writer" | "manual" | "flightstick" | "wheel" | "touch" | "keyboard";
  notes: string;
  bindings: ControlBinding[];
  sourceUrl?: string;
};

// Recommendations are PlayBound assignments, never publisher defaults or hardware tests.
// PC action names follow the respective game's catalog controls and the launcher config writers.
export const inputGuides: Readonly<Record<string, Guide>> = {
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
  const guide = Object.hasOwn(inputGuides, game.slug) ? inputGuides[game.slug] : undefined;
  if (!guide || !game.controls?.schemes?.length || game.controls.guideMode) return game;
  const { mode, bindings } = guide;
  const existing = game.controls.schemes;
  const pad = existing.find(b => b.scheme === "controller");
  if (pad?.bindings?.length || pad?.verified || pad?.supported === false) return game;
  const specialist = mode === "flightstick" || mode === "wheel";
  const external = mode === "manual" || mode === "keyboard" || mode === "touch" || specialist;
  const scheme = specialist ? mode : "controller";
  const prior = existing.find(b => b.scheme === scheme);
  if (prior?.supported === false) return game;
  if (mode === "touch" && !existing.some(b => b.scheme === "touch" && b.supported && b.bindings?.length)) return game;
  if (specialist && !prior?.supported) return game;
  if (!external && game.hasControllerSupport === false) return game;
  const label = prior?.bindings?.length ? "Default layout" : mode === "manual" ? "Manual layout" : mode === "setup" || specialist ? "Suggested layout"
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
  let overall = game.controls.notes;
  if (mode === "manual" || mode === "touch" || mode === "keyboard") {
    overall = [overall, notes].filter(Boolean).join(" ");
  } else {
    schemes.push(block);
  }
  return {
    ...game,
    hasControllerSupport: mode === "manual" ? undefined : !external,
    features: external ? (game.features ?? []).filter(f => !/^(?:playbound )?controller support$/i.test(f)) : game.features,
    controls: { ...game.controls, schemes, notes: overall, guideMode: mode, manualLayout: mode === "manual" ? bindings : undefined },
  };
}
