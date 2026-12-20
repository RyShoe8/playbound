import { connection, Types } from "mongoose";
import Party, { type PartyDoc } from "../models/Party";
import { list } from "./registry";
import { isIPv4 } from "node:net";

// Never store guest addresses on the party, its event stream or the job log.
const consent = () =>
  connection.db!.collection<{
    _id: string;
    owner: string;
    accessId: string;
    user: string;
    ip: string;
    expires: Date;
  }>("orbitguestrequests");
const active = {
  status: { $ne: "ended" },
  visibility: "friends",
  hostMode: "public",
};
async function machine(owner: string, id: string, host: string) {
  const item = (await list(owner)).machines.find((m) => m.id === id);
  if (
    !item?.pairedAt ||
    !("cloud" in item) ||
    item.cloud !== "ubuntu" ||
    item.joinAddress !== host
  )
    throw Error("Reconnect Orbit.");
}

export async function guestRequest(
  user: string,
  party: string,
  accessId: string,
  ip: string | null,
) {
  const key = accessId + ":" + user;
  const requests = consent();
  if (!ip) {
    await requests.deleteOne({ _id: key });
    return { ok: true };
  }
  if (!isIPv4(ip)) throw Error("IPv4 required");
  const room = await Party.findOne({
    ...active,
    _id: party,
    "members.userId": user,
    "publicServer.accessId": accessId,
  }).lean<PartyDoc>();
  const server = room?.publicServer;
  if (
    !room ||
    !server?.orbitMachine ||
    !server.host ||
    String(room.leaderId) === user
  )
    throw Error("Unavailable");
  const owner = String(room.leaderId);
  await machine(owner, server.orbitMachine, server.host);
  await requests.createIndex({ expires: 1 }, { expireAfterSeconds: 0 });
  await requests.updateOne(
    { _id: key },
    {
      $set: {
        user,
        owner,
        accessId,
        ip,
        expires: new Date(Date.now() + 10 * 60 * 1000),
      },
    },
    { upsert: true },
  );
  return { ok: true };
}

export async function guestReview(owner: string, id: string, port: number) {
  const room = await Party.findOne({
    ...active,
    leaderId: new Types.ObjectId(owner),
    "publicServer.orbitMachine": id,
    "publicServer.port": port,
  }).lean<PartyDoc>();
  const server = room?.publicServer;
  if (!room || !server?.accessId || !server.host) return { requests: [] };
  await machine(owner, id, server.host);
  const members = room.members
    .map((m) => String(m.userId))
    .filter((x) => x !== owner);
  const rows = await consent()
    .find({
      owner,
      accessId: server.accessId,
      user: { $in: members },
      expires: { $gt: new Date() },
    })
    .limit(15)
    .toArray();
  return { requests: [...new Set(rows.map((r) => r.ip))] };
}
