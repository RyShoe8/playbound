import { z } from "zod";
import { PUBLIC_LISTABLE_STATUSES } from "./types";

// The sender must still own the same plan at delivery time. Compare its
// contents even with a valid id, since an organizer can edit or cancel it.
export const planSnapshot = z
  .object({
    title: z.string().min(3).max(150),
    gameSlug: z.string().max(200).nullable(),
    editionSlug: z.string().max(200).nullable(),
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime(),
  })
  .strict();

type Choice = {
  title: string;
  gameSlug?: string | null;
  editionSlug?: string | null;
  startsAt: Date;
  endsAt: Date;
};

export function friendPlanKey(owner: string, requestId: string | undefined, fields: Choice) {
  // Clients predating request IDs retry the exact same details. Never let
  // those retries claim a different edition or an unrelated generic party.
  return (
    "friends:" +
    owner +
    ":" +
    (requestId ??
      JSON.stringify([fields.startsAt, fields.endsAt, fields.gameSlug, fields.editionSlug, fields.title]))
  );
}

export function currentPlan(owner: string, choice: z.infer<typeof planSnapshot> | Choice) {
  return {
    organizerId: owner,
    createdBy: owner,
    eventType: "party",
    visibility: "unlisted",
    status: { $in: PUBLIC_LISTABLE_STATUSES.filter((s) => s !== "completed" && s !== "live") },
    title: choice.title,
    gameSlug: choice.gameSlug || null,
    editionSlug: choice.editionSlug || null,
    startsAt: new Date(choice.startsAt),
    endsAt: new Date(choice.endsAt),
  };
}
