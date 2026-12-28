import { previewCards, matchesCampaign } from "./campaignSamples.mjs";

// The order and filters of the campaign list, shared by the site and the launcher.
// A shelf says what this player has: {installed, owned, paid}, each a list of game slugs.
import {isTrial} from "./campaignTrials.mjs";

export const noFilters = {game:"", search:"", access:"", players:"", style:"", ready:false};

export const partySizes = [["","Any"],["1","Solo"],["2","2"],["3","3"],["4","4"],["5","5+"]];
export const playStyles = [["","Any"],["coop","Co-op"],["versus","Versus"]];
export const accessChoices = [["","All"],["library","Your library"],["free","Free games"],["paid","Paid games"]];

export const accessSections = {
  library: ["From your library", "You already have the game, so these come first."],
  free: ["Free to play", "The campaign and the game both cost nothing."],
  paid: ["Games you’d need to buy", "The campaign is free. The game is sold separately."],
};

/** Shown before "Show all". Two full rows on a wide screen. */
export const sectionPreview = 8;

export function campaignAccess(card, shelf) {
  if (shelf?.installed?.includes(card.slug) || shelf?.owned?.includes(card.slug)) return "library";
  return shelf?.paid?.includes(card.slug) ? "paid" : "free";
}

export function accessBadge(card, shelf) {
  if (shelf?.installed?.includes(card.slug)) return "Installed";
  return {library:"In library", free:"Free", paid:"Paid game"}[campaignAccess(card, shelf)];
}

/** Can this player start it now? `rooms` is the /api/campaigns answer. */
export function campaignReady(card, rooms) {
  if (isTrial(card)) return Boolean(rooms?.enabled && rooms.trials?.includes(card.key));
  if (card.collection) return Boolean(rooms?.enabled && rooms.routes?.includes(card.key));
  if (card.previewOnly) return false;
  return Boolean((rooms?.enabled && rooms.startable?.includes(card.slug)) || rooms?.solo?.includes(card.slug));
}

/** Why a campaign can only be read for now, or nothing when it is open or unknown. */
export function campaignClosed(card, rooms) {
  if (isTrial(card)) return Boolean(rooms && !rooms.signIn && !campaignReady(card,rooms));
  if (card.collection) return Boolean(rooms && !rooms.signIn && !campaignReady(card, rooms));
  return Boolean(card.previewOnly || (card.slug === "valorant" && !rooms?.valorant));
}

function fitsParty(card, size) {
  if (!size) return true;
  if (!card.players) return false;
  const [min, max] = card.players;
  return size === "5" ? max >= 5 : min <= Number(size) && max >= Number(size);
}

export function filterCampaigns(filters, shelf, rooms, cards = previewCards) {
  return cards.filter(card => matchesCampaign(card, filters.game, filters.search) &&
    (!filters.access || campaignAccess(card, shelf) === filters.access) &&
    fitsParty(card, filters.players) &&
    (!filters.style || (filters.style === "versus") === Boolean(card.versus)) &&
    (!filters.ready || campaignReady(card, rooms)));
}

export function filtersActive(filters) {
  return Object.keys(noFilters).some(name => filters[name] && String(filters[name]).trim());
}

// One game can have dozens of campaigns. Deal the cards out a game at a time
// so it never fills the first rows by itself.
function mixGames(cards) {
  const byGame = new Map();
  for (const card of cards) byGame.set(card.slug, [...(byGame.get(card.slug) || []), card]);
  const mixed = [];
  for (let i = 0; mixed.length < cards.length; i++)
    for (const list of byGame.values()) if (list[i]) mixed.push(list[i]);
  return mixed;
}

/** Installed, then owned, then free, then paid. Open campaigns lead each group. */
export function orderCampaigns(cards, shelf, rooms) {
  const rank = card => {
    if (shelf?.installed?.includes(card.slug)) return 0;
    return {library:1, free:2, paid:3}[campaignAccess(card, shelf)];
  };
  return [0,1,2,3].flatMap(level => {
    const group = cards.filter(card => rank(card) === level);
    // Open now, then unknown or closed for the moment, then never opened yet.
    const step = card => campaignReady(card, rooms) ? 0 : card.previewOnly && !card.collection ? 3 : campaignClosed(card, rooms) ? 2 : 1;
    return [0,1,2,3].flatMap(at => mixGames(group.filter(card => step(card) === at)));
  });
}

export function campaignSections(cards, shelf, rooms) {
  const ordered = orderCampaigns(cards, shelf, rooms);
  return Object.entries(accessSections).map(([key, [title, hint]]) => ({
    key, title, hint, cards: ordered.filter(card => campaignAccess(card, shelf) === key),
  })).filter(section => section.cards.length);
}

/** Up to five campaigns for the top of the page, each from a different game. */
export function spotlightCampaigns(shelf, rooms, cards = previewCards) {
  const games = new Set();
  return orderCampaigns(cards, shelf, rooms)
    .filter(card => !games.has(card.slug) && games.add(card.slug)).slice(0, 5);
}

/** How many campaigns one more tap would leave, so a dead end can be switched off. */
export function countWith(change, filters, shelf, rooms, cards = previewCards) {
  return filterCampaigns({...filters, ...change}, shelf, rooms, cards).length;
}

/** Every game with a campaign, in the same order as the list. */
export function campaignGameList(shelf, cards = previewCards) {
  const games = new Map();
  for (const card of orderCampaigns(cards, shelf)) if (!games.has(card.slug)) games.set(card.slug, card.game);
  return [...games].map(([slug, game]) => ({slug, game}));
}

// Campaigns with painted scenes use those. The rest show a frame of their own video.
const painted = new Set(["dead-letter","northline","series-mindustry","series-factorio","series-valorant"]);
export function campaignPicture(card) {
  return painted.has(card.key) ? null : "/library-owned/recaps/" + card.key + ".jpg";
}
export function campaignClip(card) {
  return "/library-owned/recaps/" + card.key + ".mp4";
}

/** Play a silent clip over a card while a mouse rests on it. Returns a cleanup. */
export function hoverClips(root, origin = "") {
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const mouse = matchMedia("(hover: hover) and (pointer: fine)");
  let timer, active;
  function stop() {
    clearTimeout(timer);
    active?.querySelector("video")?.remove();
    active = undefined;
  }
  function over(event) {
    const card = event.target.closest?.("[data-clip]");
    if (card === active) return;
    stop();
    if (!card || still.matches || !mouse.matches || navigator.connection?.saveData) return;
    active = card;
    timer = setTimeout(() => {
      const video = document.createElement("video");
      Object.assign(video, {muted:true, loop:true, playsInline:true, src:origin + card.dataset.clip});
      video.setAttribute("aria-hidden", "true");
      video.tabIndex = -1;
      video.onplaying = () => { video.dataset.playing = ""; };
      video.onerror = () => video.remove();
      card.querySelector(".pb-camp-art").append(video);
      void video.play().catch(() => video.remove());
    }, 350);
  }
  root.addEventListener("pointerover", over);
  root.addEventListener("pointerleave", stop);
  return () => { stop(); root.removeEventListener("pointerover", over); root.removeEventListener("pointerleave", stop); };
}
