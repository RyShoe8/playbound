/** Enable the owner's existing eBay campaign; never replace identifiers or game data. */
import mongoose from "mongoose";
import { ebayCampaignId } from "../src/lib/access/storeUrls";

async function main() {
  if (process.env.GITHUB_ACTIONS !== "true" || process.argv[2] !== "--apply") {
    throw new Error("Use the reviewed Enable existing eBay affiliate tracking workflow.");
  }
  await mongoose.connect(process.env.MONGODB_URI!, { autoIndex: false, autoCreate: false });
  try {
    const stores = mongoose.connection.db!.collection("storeproviders");
    const row = await stores.findOne({ slug: "ebay" });
    if (!row || !/^\d+$/.test(ebayCampaignId(row.affiliateId))) {
      throw new Error("Existing eBay campaign is absent or unrecognized; no change made.");
    }
    if (row.affiliateDefault !== false) {
      console.log("Existing eBay affiliate tracking is already enabled; no change made.");
      return;
    }
    const result = await stores.updateOne(
      { _id: row._id, affiliateDefault: false, affiliateId: row.affiliateId },
      { $set: { affiliateDefault: true } },
    );
    if (result.modifiedCount !== 1) throw new Error("Configuration changed concurrently; no retry performed.");
    const saved = await stores.findOne({ _id: row._id });
    if (saved?.affiliateDefault !== true || saved?.affiliateId !== row.affiliateId) {
      throw new Error("Post-write verification failed.");
    }
    console.log("Enabled existing eBay affiliate tracking. Saved campaign ID preserved. No game records changed.");
  } finally { await mongoose.disconnect(); }
}
main().catch(() => { console.error("eBay tracking activation failed; no account values emitted. Inspect configuration before retrying."); process.exitCode = 1; });
