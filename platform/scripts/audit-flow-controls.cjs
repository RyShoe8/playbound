// Inventory control declarations, including the creation sites for generated controls.
// A factory can render many controls. This index describes source sites, not click counts.
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "../..");
const rows = [];
function scan(file, surface) {
  const absolute = path.join(root, file);
  if (fs.statSync(absolute).isDirectory()) {
    for (const name of fs.readdirSync(absolute).sort()) {
      if (!["vendor", "__tests__", "node_modules"].includes(name) && !(surface === "Launcher" && name === "library-owned")) {
        scan(file + "/" + name, surface);
      }
    }
    return;
  }
  if (!/\.(?:[cm]?js|tsx?|html)$/.test(file) || /\.(?:test|spec|d)\./.test(file)) return;
  const content = fs.readFileSync(absolute, "utf8");
  const markers = new RegExp([
    /<(button|select|option|textarea|input|dialog|summary|details|Link|a|PremiumSelect|[A-Z]\w*(?:Modal|Dialog|Picker|Button|Drawer|Menu|Sheet|Select|Form))\b/,
    /\b(?:createElement|element|h|add)\(\s*["'](button|input|select|option|textarea|dialog|summary|details|a)["']/,
    /\badd\(\s*[\w.]+,\s*["'](button|input|select|option|textarea|dialog|summary|details|a)["']/,
    /\b(button|control|link)\(\s*["'`]/,
    /\b(role\s*(?:=|:)\s*["'](?:dialog|menu|tab|switch|button|alertdialog)["'])/,
    /\b(showModal|showMessageBox(?:Sync)?|showOpenDialog|showSaveDialog|BrowserWindow|WebContentsView|confirm|prompt|new Option|alert|window\.open)\b(?=\s*\()/,
    /\b(modal-overlay|modal-backdrop|drawer-overlay|aria-haspopup)\b/,
  ].map(re => re.source).join("|"), "g");
  let start = 0, line = 1;
  for (const hit of content.matchAll(markers)) {
    line += content.slice(start, hit.index).split("\n").length - 1;
    start = hit.index;
    const summary = content.slice(start,start+260).split("\n",1)[0].replace(/\s+/g," ").slice(0,200);
    rows.push([surface,file,line,hit.slice(1).find(Boolean),summary]);
  }
}
for (const dir of ["platform/src/app","platform/src/components","platform/src/lib","platform/src/hooks"]) scan(dir,"Web");
scan("platform/public/library-owned","Shared");
for (const dir of ["launcher/renderer","launcher/services","launcher/main.js","launcher/bootstrap.js"]) scan(dir,"Launcher");
console.log("Surface,Source,Line,Declaration,Snippet");
for (const row of rows) console.log(row.map(x=>'"'+String(x).replaceAll('"','""')+'"').join(","));
