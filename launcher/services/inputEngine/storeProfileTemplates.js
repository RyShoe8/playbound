"use strict";

// Templates describe explicit key outputs, not claims of game compatibility.
// Reviewed recipes can replace every key/label without changing launcher code.
const TEMPLATES = {
  pointer: [
    ["select", "Select / drag", "RT", "mouse:left"], ["secondary", "Secondary click", "LT", "mouse:right"],
    ["confirm", "Select / drag", "A", "mouse:left"], ["back", "Secondary click", "B", "mouse:right"],
    ["middle", "Middle click / drag", "RB", "mouse:middle"],
    ["scrollUp", "Scroll up", "DPAD_UP", "wheel:120"], ["scrollDown", "Scroll down", "DPAD_DOWN", "wheel:-120"],
  ],
  cursor: [
    ["up", "Pan / up arrow", "LEFT_UP", "ArrowUp"], ["down", "Pan / down arrow", "LEFT_DOWN", "ArrowDown"],
    ["left", "Pan / left arrow", "LEFT_LEFT", "ArrowLeft"], ["right", "Pan / right arrow", "LEFT_RIGHT", "ArrowRight"],
    ["select", "Select / drag", "RT", "mouse:left"], ["secondary", "Secondary click / command", "LT", "mouse:right"],
    ["confirm", "Confirm", "A", "Enter"], ["back", "Back / menu", "B", "Escape"],
    ["space", "Space", "X", "Space"], ["tab", "Tab", "Y", "Tab"],
    ["shift", "Shift modifier", "RB", "LeftShift"], ["control", "Control modifier", "LS", "LeftCtrl"],
    ["middle", "Middle click / drag", "RS", "mouse:middle"], ["menu", "Menu", "START", "Escape"],
    ["inventory", "Inventory / I", "BACK", "I"],
    ["scrollUp", "Scroll up / zoom in", "DPAD_UP", "wheel:120"], ["scrollDown", "Scroll down / zoom out", "DPAD_DOWN", "wheel:-120"],
    ["previous", "Previous / left arrow", "DPAD_LEFT", "ArrowLeft"], ["next", "Next / right arrow", "DPAD_RIGHT", "ArrowRight"],
  ],
  fps: [
    ["up", "Move forward", "LEFT_UP", "W"], ["down", "Move backward", "LEFT_DOWN", "S"],
    ["left", "Move left", "LEFT_LEFT", "A"], ["right", "Move right", "LEFT_RIGHT", "D"],
    ["select", "Fire / select", "RT", "mouse:left"], ["secondary", "Aim / secondary", "LT", "mouse:right"],
    ["jump", "Jump", "A", "Space"], ["crouch", "Crouch", "B", "LeftCtrl"],
    ["reload", "Reload", "X", "R"], ["use", "Interact", "Y", "E"],
    ["melee", "Melee / F", "RB", "F"], ["sprint", "Sprint / walk modifier", "LS", "LeftShift"],
    ["inventory", "Inventory / scoreboard", "BACK", "Tab"], ["menu", "Menu", "START", "Escape"],
    ["map", "Map / M", "RS", "M"],
    ["slot1", "Slot 1", "DPAD_UP", "1"], ["slot2", "Slot 2", "DPAD_RIGHT", "2"],
    ["slot3", "Slot 3", "DPAD_DOWN", "3"], ["slot4", "Slot 4", "DPAD_LEFT", "4"],
  ],
};

function outputFor(key) {
  if (key.startsWith("mouse:")) return { type: "mouseButton", button: key.slice(6) };
  if (key.startsWith("wheel:")) return { type: "mouseWheel", delta: Number(key.slice(6)) };
  return { type: "key", vk: key };
}

function compileStoreProfile(recipe, slug, editionSlug = null) {
  if (!TEMPLATES[recipe.template]) throw new Error(`Unknown controller template: ${recipe.template}`);
  const templateRows = TEMPLATES[recipe.template];
  const rows = templateRows.filter(row => recipe.keys?.[row[0]] !== null).map(row => [...row]);
  for (const id of Object.keys(recipe.keys || {})) {
    if (!templateRows.some(row => row[0] === id)) throw new Error(`Unknown controller action: ${id}`);
  }
  for (const row of rows) {
    const override = recipe.keys?.[row[0]];
    if (override) { row[3] = override.key; row[1] = override.label || row[1]; }
  }
  const actions = rows.map(([id, label, , key]) => ({ id, label, output: outputFor(key) }));
  const bindings = rows.map(([actionId, , physicalInput]) => ({ actionId, physicalInput }));
  const shortcutInputs = recipe.template === "pointer" || recipe.shortcuts?.length === 0 ? [] : ["A", "B", "X", "Y", "DPAD_UP", "DPAD_RIGHT", "DPAD_DOWN", "DPAD_LEFT"];
  const shortcutKeys = recipe.shortcuts || ["1", "2", "3", "4", "5", "6", "7", "8"];
  if (shortcutInputs.length && shortcutKeys.length !== shortcutInputs.length) throw new Error("Controller shortcut layer requires eight outputs");
  const shortcuts = shortcutInputs.map((physicalInput, i) => {
    const actionId = `shortcut${i + 1}`;
    actions.push({ id: actionId, label: `Shortcut ${shortcutKeys[i]}`, output: outputFor(shortcutKeys[i]) });
    return { actionId, physicalInput };
  });
  return {
    gameSlug: slug, editionSlug, name: `PlayBound ${recipe.assurance === "documented" ? "Controls Preview" : "Starter Layout"} — ${recipe.title}`,
    version: "0.1.0", platform: "windows", inputStrategy: "keyboard_mouse", status: "testing",
    antiCheatCompatibility: "unknown", testedControllers: [], assurance: recipe.assurance || "starter",
    notes: `${recipe.notes || "Suggested keyboard/mouse layout. Compare the bindings with the game's controls before playing; this is not a game-tested profile."}${shortcutInputs.length ? " Hold LB for shortcuts." : ""} Right stick moves the mouse. Text entry may still require a keyboard.`,
    sources: recipe.sources || [], actions, bindings,
    contexts: shortcutInputs.length ? [{ id: "shortcuts", name: "Hold LB: shortcuts", trigger: "LB", bindings: [...bindings.filter(binding => !shortcutInputs.includes(binding.physicalInput)), ...shortcuts] }] : [],
    stickMouseSettings: { enabled: true, deadzone: 0.16, sensitivity: recipe.template === "fps" ? 1.1 : 0.8 },
  };
}
module.exports = { TEMPLATES, compileStoreProfile };
