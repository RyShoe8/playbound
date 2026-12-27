import type { MissionCard } from "../../../public/library-owned/campaignSamples.mjs";
import { libraryCampaign } from "./campaignLibrary";
import { previewCampaign } from "./campaignPreview";
import { hasOperation } from "./campaignOperations";

export type ChecklistItem = {
  id: string; label: string;
  /** "partial" is playable and worth knowing about. "missing" keeps the campaign closed. */
  state: "ready" | "partial" | "missing";
  detail: string;
};

const count = (n: number, one: string, many = one + "s") => n + " " + (n === 1 ? one : many);
const present = (text?: string | null) => !!text?.trim();

/** Everything a campaign's base data has to have before a group can start it. */
export function campaignChecklist(card: MissionCard): ChecklistItem[] {
  const library = libraryCampaign(card.key);
  const preview = previewCampaign(card.key);
  const items: ChecklistItem[] = [];
  const add = (id: string, label: string, state: ChecklistItem["state"] | boolean, detail: string) =>
    items.push({ id, label, state: state === true ? "ready" : state === false ? "missing" : state, detail });
  if (!preview) return [{ id: "missions", label: "Missions", state: "missing", detail: "The campaign can’t be opened" }];
  const total = preview.chapters.length;
  const orders = preview.chapters.map(chapter => chapter.sides[0]);

  add("rights", "Rights and credits", library ? present(library.by) && present(library.licence) && /^https:\/\//.test(library.source) : true,
    library ? library.by + " · " + library.licence : "Written by PlayBound");
  add("missions", "Missions", total === card.chapters && new Set(preview.chapters.map(c => c.name)).size === total, count(total, "mission"));
  const goals = orders.filter(o => o.orders.every(x => present(x.goal))).length;
  add("objectives", "Objective for every mission", goals === total, goals + " of " + total);
  const stories = orders.filter(o => present(o.story)).length;
  const ours = library?.missions.filter(m => m.storyFrom === "playbound").length ?? total;
  add("story", "Story for every mission", stories === total, stories + " of " + total + (ours === total ? " · written by PlayBound" : ours ? " · " + ours + " written by PlayBound" : " · the campaign’s own"));
  const guides = orders.filter(o => o.orders.every(x => x.steps.length === 3 && x.steps.every(present) && present(x.tip))).length;
  add("orders", "Steps and a tip for every mission", guides === total, guides + " of " + total);
  add("ending", "Ending", library ? library.ending.length === 2 && library.ending.every(present) : true, library ? "Written by PlayBound" : "Ready");
  add("video", "Poster and preview video", card.library ? !!card.media : true, card.library && !card.media ? "Not made yet" : "Ready");
  add("stats", "Player stats", preview.stats.missions.length === total && preview.achievements.length ? true : "partial",
    library ? "Result, time and badges. " + library.game + " doesn’t report more per player" : preview.achievements.length ? "Results and badges" : "Results, no badges");
  if (library) {
    const read = library.missions.filter(m => m.scenarios?.length || m.through || m.waves || m.cores).length;
    const fought = library.missions.filter(m => m.fought).length;
    add("results", "Automatic result for every mission", read !== total ? false : fought ? "partial" : true,
      fought ? "The crew confirms who won the last battle" : read + " of " + total);
    add("addons", "Add-ons", library.needs.every(n => present(n.id)), library.addon || library.needs.length
      ? count(library.needs.length + (library.addon ? 1 : 0), "add-on") + ", installed by the launcher" : "None needed");
    add("seats", "Players", library.min >= 1 && library.max >= library.min && library.max <= 6, library.min === library.max ? library.min + " players" : library.min + " to " + library.max + " players");
  } else add("results", "Automatic result for every mission", !hasOperation(card.slug), hasOperation(card.slug) ? "No reader yet" : total + " of " + total);
  return items;
}

/** Why the campaign can't open yet, or null. */
export function checklistIssue(items: ChecklistItem[]) {
  const missing = items.filter(item => item.state === "missing").map(item => item.label.toLowerCase());
  return missing.length ? "Missing " + missing.join(", ") : null;
}
