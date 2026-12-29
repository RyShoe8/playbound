/*
 * One edition in a list: artwork, what it is, and the way to its page. The same
 * row as the website's EditionCard.tsx. Styles: gamePage.css, `.edition-list`.
 */
import { escapeHtml, resizedImageUrl } from "./shared.js";
import { addCardInfo } from "./cardInfo.js";

const TYPES = {
  official: "Official", community: "Community", private: "Private server",
  remaster: "Remaster", launcher: "Launcher", enhanced: "Enhanced",
};
const VERIFIED = {
  official: "Official", install_verified: "Install Verified", playbound_verified: "PlayBound Verified",
  community_verified: "Community Verified", deprecated: "Deprecated",
};

export function editionVerificationLabel(ed) {
  if (ed.verified === false && ed.verificationLevel !== "deprecated") return "Unverified";
  return VERIFIED[ed.verificationLevel] || "";
}

export function cardImage(ed, game = {}) {
  const fallback = ed.coverImage || ed.heroImage || game.coverImage || "";
  const wide = ed.linkedArt?.wide;
  const small = wide && resizedImageUrl(wide, 640, ed.linkedArt);
  const src = small && small !== wide ? small : ed.linkedArt?.logo || fallback || wide;
  // A full-size project image is a last resort when the thumbnail is dead.
  return { src, fallback: src === fallback ? wide : fallback };
}

export function editionCardHtml(ed, { game = {}, gameTitle = "", needsBase = false } = {}) {
  const { src: art } = cardImage(ed, game);
  const about = ed.shortDescription || ed.description || "";
  const facts = [...new Set([TYPES[ed.editionType], editionVerificationLabel(ed), ed.isStandalone && "Standalone"].filter(Boolean))];
  // Only what the original game lacks; the rest is on the page around it.
  const known = new Set((game.features || []).map(feature => feature.toLowerCase()));
  const added = (ed.features || []).filter(feature => !known.has(feature.toLowerCase())).slice(0, 4);
  const version = ed.version ? String(ed.version).replace(/^v(?=\d)/i, "") : "";
  return `
    <div class="edition-art">${art ? `<img src="${escapeHtml(art)}" alt="" loading="lazy" />` : ""}</div>
    <div class="edition-info">
      ${ed.shortLabel ? `<span class="pb-edition-id">${escapeHtml(ed.shortLabel)}</span>` : ""}
      <h3>${escapeHtml(ed.editionName)}</h3>
      ${gameTitle ? `<p class="edition-game">${escapeHtml(gameTitle)}</p>` : ""}
      <div class="edition-facts">
        ${facts.map(fact => `<span class="chip">${escapeHtml(fact)}</span>`).join("")}
        ${version ? `<span>Version ${escapeHtml(version)}</span>` : ""}
      </div>
      ${about ? `<p class="edition-about">${escapeHtml(about)}</p>` : ""}
      ${added.length ? `<ul class="game-features">${added.map(feature => `<li>${escapeHtml(feature)}</li>`).join("")}</ul>` : ""}
    </div>
    <div class="edition-actions">
      <button type="button" class="btn-primary">View edition</button>
      ${needsBase ? `<p class="edition-note">Needs the original game</p>` : ""}
    </div>`;
}

export function fitEditionImage(img, logo) {
  if (logo || (img.naturalHeight && img.naturalWidth >= img.naturalHeight * 2.7)) {
    Object.assign(img.style, { objectFit: logo ? "scale-down" : "contain", background: "#0b1729" });
  }
}

export function editionCard(ed, options, open) {
  const card = document.createElement("article");
  card.className = "edition-card";
  card.innerHTML = editionCardHtml(ed, options);
  addCardInfo(card, { title: ed.editionName, kind: ed.shortLabel || "Edition",
    parent: ed.gameTitle || options?.game?.title || options?.gameTitle, about: ed.shortDescription || ed.description,
    year: ed.releaseYear, platforms: ed.platforms, features: ed.features, details: [options?.needsBase && "Base game required"] });
  const img = card.querySelector("img");
  if (img) {
    const { src, fallback } = cardImage(ed, options?.game);
    img.onload = () => fitEditionImage(img, img.getAttribute("src") === ed.linkedArt?.logo);
    if (img.complete) img.onload();
    img.onerror = () => {
      img.removeAttribute("style");
      if (fallback && fallback !== src && img.getAttribute("src") === src) img.src = fallback;
      else img.remove();
    };
  }
  card.addEventListener("click", open);
  return card;
}
