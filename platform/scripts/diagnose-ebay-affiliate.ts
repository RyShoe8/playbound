/** Read-only, redacted inspection of the saved eBay Commerce configuration. */
import mongoose from "mongoose";
import { ebayCampaignId } from "../src/lib/access/storeUrls";
import { physicalCopyLink } from "../src/lib/commerce/marketplaceSearch";

async function main() {
  await mongoose.connect(process.env.MONGODB_URI!, { autoIndex: false, autoCreate: false });
  try {
    const row = await mongoose.connection.db!.collection("storeproviders").findOne(
      { slug: "ebay" },
      { projection: { _id: 0, affiliateId: 1, affiliateParam: 1, affiliateUrlTemplate: 1, affiliateDefault: 1 } },
    );
    const id = typeof row?.affiliateId === "string" ? row.affiliateId.trim() : "";
    const param = typeof row?.affiliateParam === "string" ? row.affiliateParam.trim() : "";
    const template = typeof row?.affiliateUrlTemplate === "string" ? row.affiliateUrlTemplate.trim() : "";
    let format = id ? "plain-id" : "empty";
    try {
      const url = new URL(id);
      format = ["ebay.us", "ebay.to"].includes(url.hostname.toLowerCase()) ? "ebay-short-link"
        : /(^|\.)ebay\./i.test(url.hostname) ? "ebay-link" : "other-url";
    } catch { /* plain ID */ }
    const enabled = row?.affiliateDefault !== false;
    const search = physicalCopyLink("diagnostic", { id: "123456789012", title: "Diagnostic", priceCents: 100, shippingCents: 0 }, enabled
      ? { eBay: { id, param: param || "campid", template } } : {});
    console.log(JSON.stringify({
      recordExists: Boolean(row), enabled, idPresent: Boolean(id), idFormat: format,
      campaignRecognized: Boolean(ebayCampaignId(id)), templatePresent: Boolean(template),
      queryParameter: !param ? "default-campid" : param === "campid" ? "campid" : "other",
      generatedAffiliate: search.affiliate,
      generatedCampaignPresent: new URL(search.url).searchParams.has("campid"),
    }, null, 2));
  } finally { await mongoose.disconnect(); }
}
main().catch(() => { console.error("eBay configuration diagnostic failed; no configuration values emitted."); process.exitCode = 1; });
