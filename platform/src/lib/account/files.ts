import { connection, Types } from "mongoose";
import { DeleteObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { list, del } from "@vercel/blob";
import { assertSaveKey, saveStorageConfigured, saveStore, legacyStore, type Store } from "@/lib/saves/storage";

// Re-list the first batch on retry. Never accept a prefix or URL from the browser.
async function eraseSaves(store: Store, id: string) {
  const Prefix = "saves/"+id+"/";
  const Bucket = store.bucket;
  try {
    for (;;) {
      const page = await store.client.send(new ListObjectsV2Command({Bucket,Prefix,MaxKeys:40}));
      const objects = page.Contents || [];
      if (!objects.length && page.IsTruncated) throw Error("Incomplete save listing");
      for (const object of objects) {
        if (!object.Key?.startsWith(Prefix)) throw Error("Unexpected save prefix");
        assertSaveKey(object.Key);
      }
      for (let i=0;i<objects.length;i+=4) {
        await Promise.all(objects.slice(i,i+4).map(({Key})=>store.client.send(new DeleteObjectCommand({Bucket,Key}))));
      }
      if (!page.IsTruncated) return;
    }
  } finally { store.client.destroy(); }
}

export async function eraseFiles(id:string) {
  if (!/^[a-f0-9]{24}$/.test(id)) throw Error("Invalid account");
  const hasSaves = saveStorageConfigured();
  if (hasSaves) await eraseSaves(saveStore(),id);
  const legacy = legacyStore();
  if (legacy) await eraseSaves(legacy,id);
  // Fail closed in production if storage credentials are unexpectedly absent.
  if (process.env.VERCEL_ENV === "production" && (!hasSaves || !process.env.BLOB_READ_WRITE_TOKEN)) {
    throw Error("Account storage unavailable");
  }
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const prefix = "events/cover-"+id+"-";
    for (;;) {
      const page = await list({prefix,limit:100});
      if (page.blobs.some(b=>!b.pathname.startsWith(prefix))) throw Error("Unexpected cover prefix");
      if (page.blobs.length) await del(page.blobs.map(b=>b.url));
      if (!page.hasMore) break;
      if (!page.blobs.length) throw Error("Incomplete cover listing");
    }
  }
}

export async function removeWorldMembership(user: Types.ObjectId) {
  const worlds = connection.db!.collection<{_id:Types.ObjectId;memberIds:Types.ObjectId[];createdBy:Types.ObjectId}>("savedworlds");
  for await (const world of worlds.find({$or:[{createdBy:user},{memberIds:user}]})) {
    const others = world.memberIds.filter(member=>!user.equals(member));
    const match = {_id:world._id, memberIds:world.memberIds, createdBy:world.createdBy};
    if (others.length) {
      const updated = await worlds.updateOne(match,{$set:{memberIds:others,
        ...(user.equals(world.createdBy) ? {createdBy:others[0]} : {})}});
      if (!updated.matchedCount) throw Error("World membership changed");
    } else {
      // Reject new joins to a private world while its host removes the files.
      if (!user.equals(world.createdBy)) throw Error("Unknown world owner");
      const {deleteSavedWorldOnHost} = await import("@/lib/gameHost/client");
      const locked = await worlds.updateOne(match,{$set:{memberIds:[]}});
      if (!locked.matchedCount || !await deleteSavedWorldOnHost(String(world._id))) throw Error("World cleanup pending");
      const removed = await worlds.deleteOne({...match,memberIds:[]});
      if (!removed.deletedCount) throw Error("World membership changed");
    }
  }
}
