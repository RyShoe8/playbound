import { escapeHtml } from "./shared.js";
import { uiIcon } from "./uiIcons.js";

const GROUPS = [
  { kind: "free", heading: "Download", action: "Free download", icon: "download" },
  { kind: "paid", heading: "Buy the album", action: "Buy", icon: "cart" },
  { kind: "stream", heading: "Listen", action: "Listen", icon: "headphones" },
  { kind: "video", heading: "Music videos", action: "Watch", icon: "play" },
];
const METER = [34, 58, 82, 46, 94, 68, 38, 74, 100, 56, 80, 42, 64, 30];

// Same splitting as the website's platform/src/lib/soundtrackDisplay.ts.
function creditParts(credit) {
  const match = /^(.+?)\s*\(([^()]+)\)$/.exec(credit.trim());
  return match ? { name: match[1], detail: match[2] } : { name: credit, detail: null };
}
function linkParts(link) {
  const match = /^([^:]{2,24}):\s+(.+)$/.exec(link.label);
  if (match) return { name: match[2][0].toUpperCase() + match[2].slice(1), source: match[1] };
  return { name: link.label, source: new URL(link.url).hostname.replace(/^www\./, "") };
}
// openExternal refuses plain http, so such a link would do nothing when clicked.
function isWebUrl(url) {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

/** The website's Soundtrack panel (platform/src/components/GameSoundtrack.tsx); empty without data. */
export function soundtrackHtml(title, soundtrack, source) {
  if (!soundtrack) return "";
  const composers = (soundtrack.composers || []).filter(Boolean);
  const links = (soundtrack.links || []).filter((link) => link?.label && isWebUrl(link.url));
  const { includedWithGame: included, includedNote: note, summary } = soundtrack;
  if (!composers.length && !links.length && !summary && !note && typeof included !== "boolean") return "";

  const status =
    included === true
      ? `${uiIcon("circleCheck")}<strong>Included with the game</strong>`
      : included === false
        ? `${uiIcon("info")}<strong>Available separately</strong>`
        : "";
  const people = composers.map((credit) => {
    const { name, detail } = creditParts(credit);
    const url = (soundtrack.composerLinks || []).find((l) => l.composer === credit)?.url;
    const text = `${escapeHtml(name)}${detail ? `<small>${escapeHtml(detail)}</small>` : ""}`;
    return isWebUrl(url)
      ? `<li><a class="soundtrack-person" href="${escapeHtml(url)}" data-soundtrack-link>${text}${uiIcon("arrowUpRight")}</a></li>`
      : `<li><span class="soundtrack-person">${text}</span></li>`;
  });
  const groups = GROUPS.map(({ kind, heading, action, icon }) => {
    const items = links.filter((link) => link.kind === kind).map((link) => {
      const { name, source } = linkParts(link);
      const label = `${action}: ${title} soundtrack, ${link.label}${link.price ? `, ${link.price}` : ""}`;
      return `<li><a class="soundtrack-link" href="${escapeHtml(link.url)}" data-soundtrack-link aria-label="${escapeHtml(label)}">
        <span class="soundtrack-link-icon" aria-hidden="true">${uiIcon(icon)}</span>
        <span class="soundtrack-link-text"><b>${escapeHtml(name)}</b><small>${escapeHtml(source)}</small></span>
        ${link.price ? `<span class="soundtrack-price">${escapeHtml(link.price)}</span>` : ""}
      </a></li>`;
    });
    return items.length
      ? `<div class="soundtrack-group" data-kind="${kind}"><h3>${heading}</h3><ul>${items.join("")}</ul></div>`
      : "";
  }).join("");

  return `<section class="detail-section soundtrack" id="detail-soundtrack">
    <div class="soundtrack-top">
      <div class="soundtrack-meter" aria-hidden="true">${METER.map((h) => `<i style="height:${h}%"></i>`).join("")}</div>
      <div class="soundtrack-head">
        <span class="soundtrack-mark" aria-hidden="true">${uiIcon("music")}</span>
        <div>
          <h2>Soundtrack</h2>
          ${source ? `<p class="soundtrack-included">${escapeHtml(source)} · ${escapeHtml(title)}</p>` : ""}
          ${status || note ? `<p class="soundtrack-included"${included === false ? ' data-included="no"' : ""}>${status}${note ? `<span>${escapeHtml(note)}</span>` : ""}</p>` : ""}
        </div>
      </div>
      ${people.length ? `<div class="soundtrack-credits"><p class="soundtrack-credits-label">Music by</p><ul class="soundtrack-people">${people.join("")}</ul></div>` : ""}
      ${summary ? `<p class="soundtrack-summary">${escapeHtml(summary)}</p>` : ""}
    </div>
    ${groups ? `<div class="soundtrack-links">${groups}</div>` : ""}
  </section>`;
}

/** Soundtrack links open in the player's own browser. */
export function bindSoundtrack(container, openExternal, tracking) {
  container.querySelectorAll("[data-soundtrack-link]").forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      openExternal(link.href, tracking);
    });
  });
}
