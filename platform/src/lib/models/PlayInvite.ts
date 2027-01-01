import { Schema, model, models, type Types } from "mongoose";
import { PLAY_INVITE_STATUSES } from "@/lib/playTogether/types";

/**
 * Lightweight play invite — not chat.
 * Sender asks recipient to play a specific game (optional edition/mod).
 */
const PlayInviteSchema = new Schema(
  {
    senderId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    recipientId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    // A party can invite friends before its leader chooses a game. Direct
    // game invitations still require a real catalog slug.
    gameSlug: {
      type: String,
      default: "",
      required(this: { partyId?: unknown }) { return !this.partyId; },
      index: true,
    },
    editionSlug: { type: String, default: null },
    modSlug: { type: String, default: null },
    /** Sender asks the recipient to lead a party instead of inviting them to play. */
    partyRequest: { type: Boolean, default: false },
    /** Phase 4: optional party association — turns a play invite into a party invite. */
    partyId: {
      type: Schema.Types.ObjectId,
      ref: "Party",
      default: null,
      index: true,
    },
    /**
     * A PlayBound Connect room code for games that join in-game
     * (playbound-native): accepting the invite takes you straight into the
     * sender's room.
     */
    connectCode: { type: String, default: null },
    status: {
      type: String,
      enum: PLAY_INVITE_STATUSES,
      default: "pending",
      index: true,
    },
    expiresAt: { type: Date, required: true, index: true },
    respondedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

PlayInviteSchema.index(
  { senderId: 1, recipientId: 1, gameSlug: 1, status: 1 },
  { partialFilterExpression: { status: "pending" } }
);

export type PlayInviteDoc = {
  _id: Types.ObjectId;
  senderId: Types.ObjectId;
  recipientId: Types.ObjectId;
  gameSlug: string;
  editionSlug?: string | null;
  modSlug?: string | null;
  partyRequest?: boolean;
  partyId?: Types.ObjectId | null;
  connectCode?: string | null;
  status: string;
  expiresAt: Date;
  respondedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

const PlayInvite = models.PlayInvite || model("PlayInvite", PlayInviteSchema);
export default PlayInvite;
