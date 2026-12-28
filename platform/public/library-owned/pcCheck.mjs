// Keep platform-specific paragraphs separate. A shared "Windows / Mac"
// heading isn't enough to assign different requirements.
export function systemSections(text) {
  const headings = [...text.matchAll(/(?:^|[.;•·|\n]\s*)(?=(?:experimental\s+)?(windows|macOS|Mac(?: OS X)?|linux)\b)/gi)];
  if (headings.length<2 || headings[0].index!==0) return [];
  const sections = headings.map((h,i)=>{
    const system=h[1].toLowerCase();
    return {
      os:system.startsWith("mac")?"macos":system,
      text:text.slice(h.index+h[0].length, headings[i+1]?.index).trim().replace(/\.$/,""),
    };
  });
  if(new Set(sections.map(s=>s.os)).size!==sections.length ||
    sections.some(s=>!/\d+\s*(?:MB|GB|TB|GHz)\b/i.test(s.text))) return [];
  return sections;
}

// Both clients render the same public requirements, with optional per-PC results.
// No raw catalog text, driver strings or server messages are trusted as markup.
const escape = text => String(text ?? "").replace(/[&<>"']/g, ch => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
})[ch]);
const percent = n => Math.min(100, Math.max(0, Number(n) || 0));

export function apiNames(text) {
  return text.replace(/\b(?:dx|directx)\s*(9|10|11|12)\b/gi, "DirectX $1")
    .replace(/\bopengl\b/gi, "OpenGL").replace(/\bvulkan\b/gi, "Vulkan").replace(/\bmetal\b/g, "Metal");
}

const normalize = text => apiNames(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function combine(text, specs) {
  if (!text) return apiNames(specs || "");
  if (!specs || systemSections(text).length) return apiNames(text);
  const existing = " " + normalize(text) + " ";
  const extra = specs.split(" · ").flatMap(value => value.split(/, (?=dx\d+|opengl|vulkan|metal\b)/i)).filter(part => {
    if (existing.includes(" " + normalize(part) + " ")) return false;
    if (/ [MG]B RAM$/.test(part)) return !/\b(ram|system memory)\b/i.test(text);
    if (/ [MG]B of video memory$/.test(part)) return !/\b(vram|video memory)\b/i.test(text);
    if (/ [MG]B of free space$/.test(part)) return !/\b(storage|disk|drive|free space|[MGT]B free|available space|hdd|ssd)\b/i.test(text);
    if (/\b(cpu|processor|cores?)\b/i.test(part)) return !/\b(cpu|processor|cores?|ghz)\b/i.test(text);
    if (/\b(gpu|graphics card)\b/i.test(part)) return !/\b(gpu|graphics card|video card)\b/i.test(text);
    if (/\b(GTX|RTX|RX|Radeon|GeForce|Intel HD)\b/i.test(part) && /\b(GTX|RTX|RX|Radeon|GeForce|Intel HD)\b/i.test(text)) return false;
    return true;
  });
  return apiNames([text, ...extra].join(" · "));
}

export function pcListing(lines, base, facts = [], baseTitle) {
  const data = new Map(facts);
  const levels = ["min", "recommended"].flatMap(key => {
    const label = key === "min" ? "Minimum" : "Recommended";
    const own = lines?.[key]?.trim();
    const fallback = base?.[key]?.trim();
    const raw = own || fallback || "";
    const value = combine(/^(?:recommended |minimum )?(?:specifications|requirements) have not been published\.?$/i.test(raw) ? "" : raw, data.get(label));
    return value ? [{label, value, inherited:!own && !!fallback}] : [];
  });
  return { levels, baseTitle, target:data.get("Performance target"), sources:data.get("Sources") };
}

// Keep OS-specific paragraphs intact. For a single OS, put bare capacities in
// their measured rows and leave qualifiers like "SSD required" in the listing.
function remaining(value, bars, field) {
  const systems = systemSections(value);
  if (systems.length) return systems.map(s => s.text);
  const measured = new Map(bars.filter(b => b[field]).map(b => [b.key,b[field]]));
  if (!measured.size) return [value];
  const parts = value.split(/(?:,\s+|\s+·\s+|\s+and\s+(?=\d+(?:\.\d+)?\s*[MG]B (?:free|storage|RAM)\b))/i);
  return parts.filter(part => {
    const clean = part.trim().replace(/\.$/, "");
    const unit = clean.match(/^(\d+(?:\.\d+)?\s*[MG]B)\s+(RAM|system memory|VRAM|(?:of )?video memory|(?:of )?free(?: space)?|storage|disk(?: space)?)$/i);
    if (unit) {
      const key = /vram|video/i.test(unit[2]) ? "vramMB" : /ram|memory/i.test(unit[2]) ? "ramMB" : "storageMB";
      const threshold = measured.get(key);
      if (!threshold) return true;
      // A store may round a binary capacity to the nearest GB, e.g. 4000 MB.
      const amount = parseFloat(unit[1]), actual = parseFloat(threshold);
      return !(/GB/i.test(unit[1]) === /GB/i.test(threshold) &&
        (amount === actual || (Number.isInteger(amount) && Math.round(actual) === amount)));
    }
    return !["cpu","gpu"].some(key => measured.has(key) && normalize(measured.get(key)) === normalize(clean));
  });
}

function row(bar) {
  const marks = [...new Set([bar.mark,bar.targetMark])].filter(n => n != null && n < 100);
  return '<div class="pc-row" data-state="'+escape(bar.state)+'">'+
    '<div><span>'+escape(bar.label)+' <strong>'+escape(bar.have)+'</strong></span><b>'+escape(bar.status)+'</b></div>'+
    '<div class="pc-line" aria-hidden="true"><i style="width:'+percent(bar.percent)+'%"></i>'+
    marks.map(n => '<i style="left:'+percent(n)+'%"></i>').join("")+'</div>'+
    '<div>'+(bar.min ? '<span>Minimum '+escape(bar.min)+'</span>' : '')+
    (bar.rec ? '<span>Recommended '+escape(bar.rec)+'</span>' : '')+'</div>'+
    (bar.action ? '<p>'+escape(bar.action)+'</p>' : '')+'</div>';
}

export function pcCheckHtml(listing, display) {
  const {levels, target, sources, baseTitle} = listing;
  const inherited = levels.filter(level => level.inherited);
  const {bars = [], rating, notes = [], device = []} = display || {};
  const ranked = rating?.level > 0;
  const specs = levels.map(({label,value}) => {
    const lines = remaining(value, bars, label === "Minimum" ? "min" : "rec");
    return lines.length ? '<div class="pc-spec"><h4>'+escape(label)+(bars.length ? ' · additional requirements' : '')+'</h4>'+
      lines.map(line => '<p>'+escape(line)+'</p>').join("")+'</div>' : '';
  }).join("");
  let html = "";
  if (display) {
    const blocker = bars.some(b => b.state === "short");
    const passed = bars.filter(b => b.state === "enough" || (b.state === "minimum" && b.min)).length;
    const label = !ranked && blocker ? "Below minimum"
      : !ranked && passed && display.label === "Some checks incomplete"
        ? passed + (passed === 1 ? " check passed" : " checks passed") + " · more to verify"
        : display.label;
    html += '<div class="pc-result" data-tone="'+(blocker || (ranked && rating.level <= 3) ? 'bad' : ranked ? 'good' : 'pending')+'">'+
      (ranked ? '<strong>'+escape(rating.name)+'</strong><span>'+Number(rating.level)+' / '+rating.scale.length+'</span>'+
        '<div aria-hidden="true">'+rating.scale.map((_,i) => i < rating.level ? '<i class="lit"></i>' : '<i></i>').join("")+'</div>' : '')+
      '<b>'+escape(label)+'</b></div>';
    if (device.length) html += '<p class="pc-device">'+escape(device.join(" · "))+'</p>';
    for (const note of notes) html += '<p class="pc-note">'+escape(apiNames(note))+'</p>';
    html += bars.map(row).join("");
  }
  html += specs;
  if (inherited.length) html += '<p>Base game requirements'+(baseTitle ? ' from '+escape(baseTitle) : '')+
    ' · '+inherited.map(level => escape(level.label.toLowerCase())).join(" and ")+'</p>';
  if (target) html += '<p>Performance target · '+escape(target)+'</p>';
  if (sources || ranked) {
    html += '<details id="hardware-evidence"><summary>'+(ranked ? 'How we rate your PC' : 'Where these numbers come from')+'</summary>';
    if (ranked) html += '<p>'+escape(rating.line)+'</p><ol>'+rating.scale.map((step,i) =>
      '<li'+(rating.level === i+1 ? ' aria-current="step"' : '')+'><b>'+escape(step.name)+'</b> · '+escape(step.meaning)+'</li>').join("")+'</ol>';
    if (sources) html += '<p>'+escape(sources)+'</p>';
    html += '<p>Settings, drivers and mods can change performance.</p></details>';
  }
  return html;
}
