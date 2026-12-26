// Rebuild the 2x Windows installer banner with the same assets as the launcher.
// Leave the area below the wordmark empty for PBSetup's version and OS label.
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("../../platform/node_modules/sharp");
const assets = path.join(__dirname, "../assets");

async function build() {
  const {uiIcon} = await import("../renderer/uiIcons.js");
  const mark = fs.readFileSync(path.join(assets,"logo-on-dark.svg"),"utf8");
  const art = ["rocket","controllers","trophy"].map((name,i) =>
    '<g transform="translate('+(486+i*92)+' 56)">'+uiIcon(name,"",66)+'</g>').join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1560" height="352" viewBox="0 0 780 176">
    <rect width="780" height="176" fill="#0b141d"/>
    ${mark.slice(mark.indexOf("<svg")).replace('width="1500" height="340"', 'x="40" y="43" width="280" height="63.5"')}
    ${art}
    <path d="M40 175H740" stroke="#284053" stroke-width="2"/>
  </svg>`;
  await sharp(Buffer.from(svg)).png({compressionLevel:9}).toFile(path.join(assets,"setup-horizon.png"));
}
void build();
