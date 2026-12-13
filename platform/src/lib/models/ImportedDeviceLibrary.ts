import { Schema, model, models } from "mongoose";

const importedGame = new Schema({ slug: String, title: String, matchable: Boolean }, { _id: false });
const deviceLibrary = new Schema({
  userId: { type: Schema.Types.ObjectId, required: true, index: true },
  platform: String,
  deviceId: { type: String, required: true },
  games: { type: [importedGame], required: true },
  mods: [new Schema({ slug: String, title: String, baseGameSlug: String }, { _id: false })],
  digest: { type: String, required: true },
});
deviceLibrary.index({ userId: 1, deviceId: 1 }, { unique: true });
export default models.ImportedDeviceLibrary || model("ImportedDeviceLibrary", deviceLibrary);
