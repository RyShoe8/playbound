import type { FEATURES } from "@/lib/gamePayload";

// Submitters describe the game. PlayBound-specific enhancements require staff review.
export const submissionFeatures = [
  "Multiplayer",
  "Dedicated Servers",
  "Couch Co-Op",
  "Split-Screen Co-op",
  "Controller Support",
] as const satisfies readonly (typeof FEATURES)[number][];

export const featureLabels: Record<(typeof submissionFeatures)[number], string> = {
  "Multiplayer": "Online multiplayer",
  "Dedicated Servers": "Dedicated servers",
  "Couch Co-Op": "Couch co-op",
  "Split-Screen Co-op": "Split-screen co-op",
  "Controller Support": "Controller support",
};

export const submissionUrlLabels = {
  game: "Game URL",
  edition: "Edition URL",
  mod: "Mod URL",
} as const;

export type SubmittedDetails = {
  kind?: keyof typeof submissionUrlLabels;
  gameUrl?: string | null;
  website: string;
  genres?: string[];
  features?: (typeof submissionFeatures)[number][];
};
