export const outcomes = ["game", "edition", "playtest", "mod", "reject"] as const;
export type Outcome = (typeof outcomes)[number];

export function decisionMessage(decision: Outcome, parent?: string) {
  switch (decision) {
    case "game":
      return "We’ve approved your game and created a private draft. You can now edit your page, add artwork and update the game details.";
    case "edition":
      return `We’ve approved your submission as an edition of ${parent}. You can now edit your private edition page. The base game stays under its current ownership.`;
    case "playtest":
      return "We’ve approved your game for Playtest because it’s a demo or still in development. You can edit your private Playtest page now. When the full game is ready, let us know and we’ll review it for release.";
    case "mod":
      return `We’ve approved your mod for ${parent}. You can now edit your private mod page.`;
    case "reject":
      return "Thank you for sharing your work with us. We appreciate the time and care you’ve put into it. We’re passing for now because it isn’t quite the right fit for PlayBound’s catalog. You’re welcome to submit again in three months, and we’re happy to answer any questions.";
  }
}

export type DraftRef = {
  decision?: Outcome;
  draftId?: unknown;
  draftSlug?: string;
  parentSlug?: string;
};

export function draftEditor(item: DraftRef, admin = false) {
  if (!item.draftId || !item.draftSlug || !item.decision || item.decision === "reject") return null;
  const root = admin ? "/admin" : "/developer";
  if (item.decision === "edition") {
    const base = admin ? `/games/${encodeURIComponent(item.parentSlug!)}` : "";
    return `${root}${base}/editions/${item.draftId}/edit`;
  }
  const section = item.decision === "mod" ? "mods" : "games";
  return `${root}/${section}/${encodeURIComponent(item.draftSlug)}/edit`;
}
