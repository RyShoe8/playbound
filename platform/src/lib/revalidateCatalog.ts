import { revalidateTag } from "next/cache";
import { CATALOG_DETAILS_TAG, catalogGameTag } from "./catalogCacheTags";

/** Refresh shared listings and only the changed details. Omit slugs for a bulk refresh. */
export function revalidateCatalog(
  slugs?: readonly string[],
  profile: "max" | { expire: number } = { expire: 0 }
): void {
  revalidateTag("catalog", profile);
  if (slugs === undefined) {
    revalidateTag(CATALOG_DETAILS_TAG, profile);
  } else {
    for (const slug of new Set(slugs)) revalidateTag(catalogGameTag(slug), profile);
  }
}
