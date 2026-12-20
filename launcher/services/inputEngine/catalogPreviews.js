"use strict";
const path = require("node:path");

// Single outputs only. TUNG ships as a Windows mapping. The other
// layouts require explicit preview. Keep that distinction local to this module.
const shipped = new WeakSet();
const move = [
  ["LEFT_UP","W","Forward"], ["LEFT_DOWN","S","Back"],
  ["LEFT_LEFT","A","Left"], ["LEFT_RIGHT","D","Right"],
];
const cursor = [["RT","mouse:left","Click or hold to drag"]];
const menu = ["START","Escape","Menu"];
const specs = {
  // Suggested bindings for user setup, not claims about native defaults.
  // https://store.steampowered.com/news/app/3950190/view/1813041031192158
  "sport-animals": {
    title:"Sport Animals", exe:"sport animals.exe", steam:"3950190", speed:1,
    help:"Custom layout. In Settings > Binds, assign movement to W/A/S/D, then put your preferred actions on Space (A), E (X) and Left Shift (LB). Right stick moves the mouse. RT clicks. Try it in the tutorial first.",
    keys:[...move,...cursor,["A","Space","Custom Space action"],["X","E","Custom E action"],["LB","LeftShift","Custom Shift action"],menu],
  },
  // https://store.steampowered.com/news/app/4341400/view/1840944183789428
  tung: {
    shipped:true, title:"TUNG", exe:"tung.exe", steam:"4341400", speed:1,
    help:"Partial keyboard layout. Check the intro for movement keys. Left stick sends W/A/S/D, right stick moves the mouse, RT clicks and A sends Space. Restart stays on the keyboard so an accidental button press won't reset a run.",
    keys:[...move,...cursor,["A","Space","Space"],menu],
  },
  // Standalone v1.3 Data/config.ini Key_Def. Bind keys, not assumed WinMM buttons.
  "resident-evil-containment": {
    title:"Resident Evil Containment", speed:0,
    help:"Use the left stick for tank movement. Hold LT and press RT to fire. LB switches targets. Disable any overlapping native joystick bindings first.",
    keys:[...move,["LT","J","Aim"],["RT","K","Fire"],["LB","3","Change target"],
      ["B","L","Run"],["Y","I","Status"],["START","O","Options"]],
  },
  // https://bfmeladder.com/news/patch-2-02-v9-9-4-released?lang=en
  // https://bfme.fandom.com/wiki/Game_controls_%28PC%29
  "bfme-arena": {
    title:"BFME Arena", speed:1.1,
    help:"Use the right stick to point. Drag with RT to box-select, then give an order with LT. Check your 2.02 command hotkeys first.",
    keys:[...cursor, ["LT","mouse:right","Move or attack"], ["X","J","Select all buildings"],
      ["Y","E","Select matching units or buildings"], ["B","Z","Toggle planning mode"], menu],
  },
  // https://www.darkageofcamelot.com/control-and-movement/
  "eden-daoc-net-fight-for-your-realm": {
    title:"Eden", speed:1.25,
    help:"Check /keyboard first. Hold LT and move the right stick to steer. Use the bumpers to strafe. Use your keyboard for chat.",
    keys:[...move, ...cursor, ["LT","mouse:right","Steer with camera"], ["LB","Q","Strafe left"],
      ["RB","E","Strafe right"], ["A","Space","Jump"], ["B","Z","Dive"],
      ["X","F","Face target"], ["Y","V","Sprint"], menu],
  },
  // https://forum.steellegions.com/threads/a-guide-for-newbies.145/
  "steel-legions": {
    title:"Steel Legions", speed:1,
    help:"Press Y for the map, point at a destination with the right stick and press RT. Click your HQ to start a mission.",
    keys:[...cursor, ["Y","M","Map and mission objectives"]],
  },
  // https://strategywiki.org/wiki/Starsiege%3A_Tribes/Controls
  // https://wiki.tribesdepot.com/wiki/Starsiege%3A_Tribes/GriBBsY%27s_Beginner%27s_Guide_to_Tribes
  "tribes-games": {
    title:"Starsiege Tribes", exe:"tribes.exe", speed:1.4,
    help:"Original Starsiege Tribes only. Jump before pressing LT for the jetpack. Use the right stick to look around.",
    keys:[...move, ["RT","mouse:left","Fire"], ["LT","mouse:right","Jetpack"], ["A","Space","Jump"],
      ["X","P","Use pack"], ["Y","V","Voice menu"], ["BACK","Tab","Observer options"], menu],
  },
  // https://store.steampowered.com/app/3454610/Poco/
  poco: {
    title:"Poco", speed:0.9,
    help:"Point with the right stick and click with RT. Hold RT while moving the cursor to drag.",
    keys:[...cursor, ["B","Escape","Back"], ["A","Enter","Confirm"]],
  },
  // https://defkey.com/world-of-sea-battle-shortcuts
  // https://www.magicgameworld.com/world-of-sea-battle-pc-controls-complete-default-keyboard-layout/
  "world-of-sea-battle": {
    title:"World of Sea Battle", speed:1.15,
    help:"Steer with the left stick. Hold LB to reveal the pointer. Check for a conflicting Steam Input layout before playing.",
    keys:[...move, ...cursor, ["LT","mouse:right","Single cannon shot"], ["A","Space","Interact"],
      ["X","R","Repair at sea"], ["Y","E","Spyglass"], ["LB","LeftCtrl","Show pointer"],
      ["RB","Q","Swivel gun"], ["DPAD_UP","1","Round shot"], ["DPAD_RIGHT","2","Heated shot"],
      ["DPAD_DOWN","3","Bar shot"], ["DPAD_LEFT","4","Grapeshot"], menu],
  },
  // https://www.neoseeker.com/norco/walkthrough
  "norco-act-one": {
    title:"NORCO Act One", speed:0.85,
    help:"Move the pointer with the right stick. Use RT to advance dialogue or hold it to drag an inventory item onto a hotspot.",
    keys:[...cursor, ["B","mouse:right","Cancel"], menu],
  },
};

function catalogPreview(slug, edition, installed) {
  if (!Object.hasOwn(specs,slug) || (edition && edition !== "official")) return null;
  const spec = specs[slug];
  if (spec.steam && ((installed?.store && installed.store !== "steam") ||
      (installed?.storeId && String(installed.storeId) !== spec.steam))) return null;
  const exe = installed?.exe;
  if (typeof exe !== "string" || !path.win32.isAbsolute(exe) || !/\.exe$/i.test(exe)) return null;
  if (spec.exe && path.win32.basename(exe).toLowerCase() !== spec.exe) return null;
  const profile = {
    gameSlug:slug, editionSlug:"official", name:(spec.shipped?"PlayBound Controls - ":"PlayBound Preview - ") + spec.title,
    version:"0.1.0", platform:"windows", inputStrategy:"keyboard_mouse",
    status:spec.shipped?"mapped":"testing", antiCheatCompatibility:"unknown", testedControllers:[],
    notes:spec.help, contexts:[],
    actions:spec.keys.map(([id,key,label])=>({id,label,output:key.startsWith("mouse:")
      ? {type:"mouseButton",button:key.slice(6)} : {type:"key",vk:key}})),
    bindings:spec.keys.map(([id])=>({actionId:id,physicalInput:id})),
    stickMouseSettings:{...require("./responseCurve").DEFAULT_SETTINGS,enabled:spec.speed>0,sensitivity:spec.speed||1},
  };
  if(spec.shipped)shipped.add(profile);
  return profile;
}
module.exports = { catalogPreview, isShippedMapping: profile => shipped.has(profile) };
