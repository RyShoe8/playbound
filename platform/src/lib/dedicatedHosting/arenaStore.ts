import mongoose from "mongoose";
import type { Policy } from "./arenaPolicy";

export type Revision = Policy & {
  _id: string;
  previous: string | null;
  editor: string;
  at: Date;
  legacy?: boolean;
};
export const revisions = () =>
  mongoose.connection.collection<Revision>("arena_catalog_revisions");
export const pointer = () =>
  mongoose.connection.collection<{ _id: string; revision: string }>(
    "arena_catalog_current",
  );
export async function currentRevision() {
  if (!mongoose.connection.readyState) return null;
  const head = await pointer().findOne({ _id: "active" });
  if (!head) return null;
  const revision = await revisions().findOne({ _id: head.revision });
  if (!revision) throw Error("Missing Arena catalog revision");
  return revision;
}
export async function activePolicy() {
  const revision = await currentRevision();
  return revision?.legacy ? null : revision;
}
