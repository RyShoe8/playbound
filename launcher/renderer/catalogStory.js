import { escapeHtml } from "./shared.js";

// Source checkouts run renderer tests before packaging copies the shared UI.
const { catalogStory } = await import("./library-owned/catalogStory.mjs")
  .catch(() => import("../../platform/public/library-owned/catalogStory.mjs"));

function blocksHtml(blocks) {
  return blocks.map(block => {
    if (block.kind === "heading") return `<h3>${escapeHtml(block.text)}</h3>`;
    if (block.kind === "list") return `<ul>${block.items.map(({ label, text }) =>
      `<li>${label ? `<strong>${escapeHtml(label)} — </strong>` : ""}${escapeHtml(text)}</li>`
    ).join("")}</ul>`;
    return `<p>${escapeHtml(block.text)}</p>`;
  }).join("");
}

export function catalogStoryHtml(title, text, summaries) {
  const blocks = catalogStory(text, summaries, title);
  if (!blocks.length) return "";
  const name = escapeHtml(title);
  return `<section class="detail-section catalog-story">
    <h2 class="detail-section-title">About ${name}</h2>
    ${blocksHtml(blocks)}
  </section>`;
}
