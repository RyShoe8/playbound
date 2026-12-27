import { unstable_rethrow } from "next/navigation";
import dbConnect from "@/lib/db";

/** Optional community content should never take the catalog page down. */
export async function safeQuery<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    await dbConnect();
    return await fn();
  } catch (error) {
    unstable_rethrow(error);
    console.error("Catalog page query failed:", error);
    return fallback;
  }
}
