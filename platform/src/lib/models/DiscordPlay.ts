import { Schema, model, models } from "mongoose";

/**
 * A Play button posted by the bot's /play command. The bot inserts the row and
 * the first signed-in person to press Play opens the party. Nothing about the
 * Discord server or the person who typed the command is kept.
 */
const DiscordPlaySchema = new Schema({
  _id: { type: String, required: true },
  gameSlug: { type: String, required: true },
  /** Typed in the PlayBound server, so its party may be listed in #find-players. */
  home: { type: Boolean, default: false },
  partyId: { type: String, default: null },
  createdAt: { type: Date, default: Date.now, expires: 24 * 60 * 60 },
}, { collection: "discordplays" });

const DiscordPlay = models.DiscordPlay || model("DiscordPlay", DiscordPlaySchema);
export default DiscordPlay;
