import { Schema } from "mongoose";

/** One place to hear a game's music: a store, a free download, a stream or a video. */
const SoundtrackLinkSchema = new Schema(
  {
    kind: { type: String, enum: ["free", "paid", "stream", "video"], required: true },
    label: { type: String, required: true },
    url: { type: String, required: true },
    price: { type: String, default: null },
  },
  { _id: false }
);

/** Points one name in `composers` at that person's site or profile page. */
const SoundtrackComposerLinkSchema = new Schema(
  {
    composer: { type: String, required: true },
    url: { type: String, required: true },
  },
  { _id: false }
);

/** Who wrote the music and where to get it. Only official or rights-holder sources. */
export const SoundtrackSchema = new Schema(
  {
    composers: { type: [String], default: [] },
    composerLinks: { type: [SoundtrackComposerLinkSchema], default: [] },
    summary: { type: String, default: null },
    includedWithGame: { type: Boolean, default: null },
    includedNote: { type: String, default: null },
    links: { type: [SoundtrackLinkSchema], default: [] },
  },
  { _id: false }
);

