import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  Schema,
  model,
  models,
  type Model,
  type InferSchemaType,
} from "mongoose";
import { z } from "zod";
import { checkCopy, settleCopy, stepDetails } from "./worldCopies";

export const plans = [
  { machines: 1, monthly: 499, yearly: 3500 },
  { machines: 3, monthly: 999, yearly: 7000 },
  { machines: 10, monthly: 2499, yearly: 17500 },
] as const;
import { machineGames as hostGames, machineId } from "../dedicatedHosting/hostGames";
type Game = keyof typeof hostGames;
const game = z.enum(Object.keys(hostGames) as [Game, ...Game[]]);
function gameMaps(spec: (typeof hostGames)[Game]): string[] {
  return "windowsMaps" in spec ? spec.windowsMaps : spec.maps;
}
const allowedMap = (slug: Game, map: string) => gameMaps(hostGames[slug]).includes(map);
/** A mod in Luanti's library, written as author/name. */
export const modId = z.string().regex(/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,59}\/[a-z0-9_]{1,60}$/);
export const capabilities = z
  .object({
    gameInstall: z.enum(["installing", "ready", "partial", "failed"]).optional(),
    system: z.enum(["windows", "ubuntu"]).optional(),
    cores: z.number().int().min(1).max(4096).optional(),
    idleCores: z.number().min(0).max(4096).optional(),
    rosterV1: z.literal(true).optional(),
    rvglLobbyV1: z.literal(true).optional(),
    settingsV1: z.literal(true).optional(),
    modsV1: z.literal(true).optional(),
    worldsV1: z.literal(true).optional(),
    games: z.array(game).min(1).max(Object.keys(hostGames).length),
    rooms: z.number().int().min(1).max(10),
    basePort: z.union([z.literal(27960), z.literal(27969)]).optional(),
    free: z.number().int().nonnegative().safe(),
    availableMB: z.number().int().nonnegative().optional(),
    // Sizes of the drive behind `free` and of installed memory. Older agents leave them out.
    diskTotal: z.number().int().positive().safe().optional(),
    totalMB: z.number().int().positive().optional(),
    // Owners lock game keys with this before sending them. Only the machine can open them.
    publicKey: z.string().regex(/^[A-Za-z0-9+/]{388,398}={0,2}$/).optional(),
  })
  .strict();
const level = z
  .string()
  .refine(
    (map) =>
      map === "default" ||
      map === "world" ||
      Object.values(hostGames).some((g) => gameMaps(g).includes(map)),
  );
/** Some games need a server key that the owner gets from Steam or Klei. */
function needsKey(id: Game) {
  const spec = hostGames[id];
  return "steam" in spec && "key" in spec.steam;
}
function takesMods(id: Game) {
  return "mods" in hostGames[id];
}
export function managedHostAllowed(id: Game, system?: string, action?: string, map?: string) {
  if (action === "rvgl") return id === "re-volt-rvgl:rvgl-online" && system === "ubuntu" && !map;
  const spec = hostGames[id];
  if (system === "windows" && !("windows" in spec && spec.windows) &&
      !("windowsPrepared" in spec && spec.windowsPrepared)) return false;
  // Owner-imported Windows servers only start, stop and restart, even when Ubuntu manages more.
  if (!("managed" in spec) && !(system === "windows" && "ownerFolder" in spec)) return true;
  if (system === "windows") return ("windows" in spec && spec.windows) ||
    ("windowsPrepared" in spec && !map && ["start","stop","restart","status",undefined].includes(action));
  return system === "ubuntu" && !map && !["map", "configure", "backup", "restore"].includes(action ?? "");
}

export const operation = z
  .object({
    action: z.enum([
      "start",
      "restart",
      "stop",
      "map",
      "status",
      "configure",
      "backup",
      "restore",
      "kick",
      "key",
      "rvgl",
      "add-mod",
      "remove-mod",
    ]),
    mod: modId.optional(),
    input: z.discriminatedUnion("type", [
      z.object({ type: z.literal("preview") }).strict(),
      z.object({
        type: z.literal("key"),
        key: z.enum(["Up", "Down", "Left", "Right", "Return", "Escape", "BackSpace", "Tab", "space"]),
      }).strict(),
      z.object({
        type: z.literal("click"),
        x: z.number().int().min(0).max(639),
        y: z.number().int().min(0).max(479),
      }).strict(),
    ]).optional(),
    secret: z.string().regex(/^[A-Za-z0-9+/]{342}==$/).optional(),
    player: z
      .string()
      .regex(/^[a-f0-9]{32}$/)
      .optional(),
    limit: z.number().int().min(1).max(24).optional(),
    game: game.optional(),
    room: z.number().int().min(1).max(10).optional(),
    map: level.optional(),
  })
  .strict()
  .refine((x) => {
    if (
      (x.action === "kick") !== (x.player !== undefined) ||
      (x.action === "kick" && x.game !== "openarena")
    )
      return false;
    if ((x.action === "rvgl") !== (x.input !== undefined)) return false;
    if (x.action === "rvgl" && x.game !== "re-volt-rvgl:rvgl-online") return false;
    if ((x.action === "configure") !== (x.limit !== undefined)) return false;
    if ((x.action === "key") !== (x.secret !== undefined)) return false;
    if (["add-mod", "remove-mod"].includes(x.action) !== (x.mod !== undefined)) return false;
    if (x.mod && !takesMods(x.game ?? "openarena")) return false;
    if (x.action === "key" && !needsKey(x.game ?? "openarena")) return false;
    const spec = hostGames[x.game ?? "openarena"];
    if (
      "lobby" in spec &&
      spec.lobby && !("managed" in spec && "windows" in spec && spec.windows) &&
      ["configure", "backup", "restore"].includes(x.action)
    )
      return false;
    if ("rooms" in spec && (x.room ?? 1) > spec.rooms) return false;
    if (x.limit && x.limit > ("max" in spec ? spec.max : 16)) return false;
    if (x.limit && "min" in spec && x.limit < spec.min) return false;
    if (x.map && !["start", "restart", "map"].includes(x.action)) return false;
    if (x.action === "map" && !x.map) return false;
    if (!x.map) return true;
    return allowedMap(x.game ?? "openarena", x.map);
  }, "Select a supported map for this game.");
/** Work that only PlayBound starts, while it carries a world between two machines. */
const worldStep = z.object({
  action: z.enum(["status", "pack-world", "send-world", "receive-world"]),
  game,
  room: z.number().int().min(1).max(10),
  copy: z.string().uuid(),
}).strict();
export type WorldStep = z.infer<typeof worldStep>;
/** A world that can move. Satisfactory keeps its machine's own admin password inside its world. */
export function movableWorld(id: string) {
  const spec = Object.hasOwn(hostGames, id) ? hostGames[id as Game] : null;
  return Boolean(spec && "world" in spec && spec.world && !("steam" in spec && "adminPassword" in spec.steam));
}
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const secret = () => randomBytes(32).toString("hex");
const machine = new Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true },
    credential: { type: String, required: true },
    cloud: { type: String, enum: ["ubuntu", "windows"] },
    expectedIp: String,
    observedIp: String,
    claimReceipt: String,
    claimUntil: Date,
    lastSeen: Date,
    pairedAt: Date,
    version: String,
    capabilities: Schema.Types.Mixed,
  },
  { _id: false },
);
const schema = new Schema(
  {
    owner: { type: String, required: true, unique: true },
    limit: { type: Number, enum: [1, 3, 10], required: true },
    active: { type: Boolean, default: true },
    grantedBy: String,
    licenseProduct: { type: String, enum: ["forge", "orbit"] },
    billingKey: String,
    billingRefunds: [String],
    billingLive: Boolean,
    billingPrice: String,
    billingCreditInvoice: String,
    billingRequestedPrice: String,
    billingRequestedLimit: Number,
    billingInterval: { type: String, enum: ["month", "year"] },
    billingCheckout: String,
    billingSubscription: String,
    billingCustomer: String,
    billingState: String,
    billingCancel: Boolean,
    billingRevision: Number,
    paidUntil: Date,
    machines: [machine],
    pending: String,
    pendingUntil: Date,
  },
  { timestamps: true },
);
schema.index({ "machines.id": 1 }, { unique: true, sparse: true });
schema.index({ billingSubscription: 1 }, { unique: true, sparse: true });
schema.index({ pending: 1 }, { unique: true, sparse: true });
const jobs = new Schema(
  {
    key: { type: String, unique: true, required: true },
    owner: { type: String, required: true },
    machineId: { type: String, required: true },
    state: {
      type: String,
      enum: ["queued", "leased", "done", "failed"],
      required: true,
    },
    payload: Schema.Types.Mixed,
    output: Schema.Types.Mixed,
    lease: String,
    leaseEnds: Date,
    expires: Date,
    purgeAt: { type: Date, expires: 0 },
  },
  { timestamps: true },
);
jobs.index({ owner: 1, machineId: 1, state: 1, createdAt: 1 });
export const Accounts: Model<InferSchemaType<typeof schema>> =
  models.SelfHostedAccount || model("SelfHostedAccount", schema);
const Jobs: Model<InferSchemaType<typeof jobs>> =
  models.SelfHostedJob || model("SelfHostedJob", jobs);
export async function initialize() {
  await Promise.all([Accounts.init(), Jobs.init()]);
}

export async function grant(owner: string, limit: number, actor: string) {
  if (!owner || !actor || !plans.some((p) => p.machines === limit))
    throw Error("Invalid machine allowance");
  const existing = await Accounts.exists({ owner });
  const result = await Accounts.updateOne(
    {
      owner,
      billingKey: { $exists: false },
      [`machines.${limit}`]: { $exists: false },
    },
    { $set: { limit, active: true, grantedBy: actor } },
    { upsert: !existing },
  );
  if (!result.matchedCount && !result.upsertedCount)
    throw Error("Disconnect extra machines before reducing this plan.");
}
// A cloud install may take longer than an interactive SSH enrollment. Reserve
// its seat before creating anything billable. An expired reservation is never
// authorization to touch the provider's instance.
async function releaseExpired(owner: string, now = new Date()) {
  await Accounts.updateOne(
    { owner, "machines.claimUntil": { $lte: now } },
    { $pull: { machines: { claimUntil: { $lte: now } } } },
  );
}

export function machineAccessFilter() {
  return {
    active: true,
    $or: [
      { billingKey: { $exists: false } },
      {
        paidUntil: { $gt: new Date() },
        billingLive:
          process.env.VERCEL_ENV === "production" ? true : { $ne: true },
      },
    ],
  };
}
export async function list(owner: string) {
  await releaseExpired(owner);
  const account = await Accounts.findOne({ owner, ...machineAccessFilter() })
    .select("-pending -machines.credential")
    .lean();
  if (!account) throw Error("No active Self-Hosted subscription.");
  return {
    limit: account.limit,
    machines: account.machines.map(
      ({
        id,
        name,
        version,
        lastSeen,
        pairedAt,
        cloud,
        claimUntil,
        expectedIp,
        observedIp,
        capabilities,
      }) => ({
        ...(capabilities ? { capabilities } : {}),
        ...(!cloud && pairedAt && observedIp
          ? { joinAddress: observedIp }
          : {}),
        ...(cloud
          ? {
              cloud,
              claimUntil,
              ...(pairedAt && expectedIp ? { joinAddress: expectedIp } : {}),
            }
          : {}),
        id,
        name,
        version,
        lastSeen,
        pairedAt,
      }),
    ),
  };
}
// Bind an unclassified legacy grant on its first machine. Check both the
// stored choice and old machines inside the atomic seat claim.
function productFilter(product: "forge" | "orbit") {
  return {
    licenseProduct: { $in: [null, product] },
    machines: { $not: { $elemMatch: { cloud: product === "forge" ? { $ne: null } : null } } },
  };
}
const room = {
  $expr: {
    $lt: [
      { $size: "$machines" },
      { $min: ["$limit", { $ifNull: ["$billingRequestedLimit", "$limit"] }] },
    ],
  },
};
export async function issue(owner: string, now = new Date()) {
  await releaseExpired(owner, now);
  const token = secret();
  const result = await Accounts.updateOne(
    { owner, ...machineAccessFilter(), ...productFilter("forge"), ...room },
    { $set: { pending: digest(token), pendingUntil: new Date(+now + 300000) } },
  );
  if (!result.matchedCount) throw Error("No available machine slots.");
  return token;
}
export async function reserveCloud(
  owner: string,
  id: string,
  os: "ubuntu" | "windows",
  now = new Date(),
) {
  await releaseExpired(owner, now);
  const claimUntil = new Date(+now + 30 * 60_000);
  const result = await Accounts.updateOne(
    { owner, ...machineAccessFilter(), ...productFilter("orbit"), ...room, "machines.id": { $ne: id } },
    {
      $set: { licenseProduct: "orbit" },
      $push: {
        machines: {
          id,
          name: "Lightsail " + os + " " + id.slice(0, 8),
          cloud: os,
          credential: digest(secret()),
          claimUntil,
        },
      },
    },
  );
  if (
    !result.modifiedCount &&
    !(await Accounts.exists({
      owner,
      ...machineAccessFilter(),
      machines: { $elemMatch: { id, cloud: os, claimUntil: { $gt: now } } },
    }))
  )
    throw Error("No available machine slots.");
}

export async function bindCloud(
  owner: string,
  id: string,
  ip: string,
  now = new Date(),
) {
  const bound = await Accounts.updateOne(
    {
      owner,
      ...machineAccessFilter(),
      machines: {
        $elemMatch: {
          id,
          claimUntil: { $gt: now },
          $or: [{ expectedIp: { $exists: false } }, { expectedIp: ip }],
        },
      },
    },
    { $set: { "machines.$.expectedIp": ip } },
  );
  if (!bound.matchedCount) throw Error("Cloud reservation unavailable.");
}

// The provider launch script contains only a public deployment id. The agent
// generates its identity locally. Only the instance IP bound by the owner can
// complete the first claim. Repeating it with the same key recovers a lost reply.
export async function claimCloud(
  id: string,
  ip: string,
  identity: string,
  now = new Date(),
) {
  const credential = digest(identity);
  const result = await Accounts.updateOne(
    {
      ...machineAccessFilter(),
      machines: {
        $elemMatch: {
          id,
          expectedIp: ip,
          claimUntil: { $gt: now },
        },
      },
    },
    {
      $set: { "machines.$.credential": credential, "machines.$.pairedAt": now },
      $unset: { "machines.$.claimUntil": 1 },
    },
  );
  if (
    !result.modifiedCount &&
    !(await Accounts.exists({
      ...machineAccessFilter(),
      machines: {
        $elemMatch: {
          id,
          expectedIp: ip,
          credential,
          pairedAt: { $exists: true },
        },
      },
    }))
  )
    throw Error("Cloud enrollment unavailable.");
  return id;
}
export async function enroll(
  token: string,
  key: string,
  label: string,
  now = new Date(),
  recover = false,
) {
  const name = z.string().trim().min(1).max(64).parse(label);
  const credential = digest(
    z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(key),
  );
  const id = randomUUID();
  const claimReceipt = digest(token + ":" + key);
  // Claim, consume and count in one document. No capacity check outside this update can reserve a machine.
  const result = await Accounts.updateOne(
    {
      pending: digest(token),
      pendingUntil: { $gt: now },
      ...machineAccessFilter(),
      ...room,
      ...productFilter("forge"),
    },
    {
      $set: { licenseProduct: "forge" },
      $push: {
        machines: { id, name, credential, claimReceipt, pairedAt: now },
      },
      $unset: { pending: 1, pendingUntil: 1 },
    },
  );
  if (!result.modifiedCount) {
    if (!recover) throw Error("Pairing expired or already used.");
    // A lost response can be recovered only by the exact claiming agent.
    const match = {
      claimReceipt,
      credential,
      pairedAt: { $gte: new Date(now.getTime() - 120000) },
    };
    const retry = await Accounts.findOne(
      { ...machineAccessFilter(), machines: { $elemMatch: match } },
      { "machines.$": 1 },
    ).lean();
    if (retry?.machines[0]?.id) return retry.machines[0].id;
    throw Error("Pairing expired or already used.");
  }
  return id;
}
export async function disconnect(
  owner: string,
  id: string,
  allowMissing = false,
) {
  const result = await Accounts.updateOne(
    { owner, "machines.id": id },
    { $pull: { machines: { id } }, $unset: { pending: 1, pendingUntil: 1 } },
  );
  if (!allowMissing && !result.modifiedCount)
    throw Error("Machine is unavailable.");
  await Jobs.updateMany(
    { owner, machineId: id, state: { $in: ["queued", "leased"] } },
    { $set: { state: "failed" } },
  );
}
export async function authorize(owner: string, id: string) {
  if (!(await Accounts.exists({ owner, ...machineAccessFilter(), "machines.id": id })))
    throw Error("Machine is unavailable.");
}
export async function enqueue(
  owner: string,
  machineId: string,
  raw: unknown,
  key: string = randomUUID(),
  now = new Date(),
) {
  const payload = operation.parse(raw);
  const machine = (await list(owner)).machines.find((m) => m.id === machineId);
  if (!machine?.pairedAt) throw Error("Machine is unavailable.");
  const caps = machine.capabilities;
  if (!managedHostAllowed(payload.game ?? "openarena", caps?.system, payload.action, payload.map))
    throw Error("Private runtime is unavailable on this machine.");
  if (
    (payload.action === "rvgl" && !caps?.rvglLobbyV1) ||
    (payload.action === "kick" && !caps?.rosterV1) ||
    (payload.action === "key" && !caps?.publicKey) ||
    (payload.mod && !caps?.modsV1) ||
    (["configure", "backup", "restore"].includes(payload.action) &&
      !caps?.settingsV1) ||
    (payload.room ?? 1) > (caps?.rooms ?? 1) ||
    !(caps?.games ?? ["openarena"]).includes(payload.game ?? "openarena")
  )
    throw Error("Unsupported game or room.");
  const job = await Jobs.findOneAndUpdate(
    { key, owner, machineId },
    {
      $setOnInsert: {
        payload,
        state: "queued",
        expires: new Date(+now + 60000),
        purgeAt: new Date(+now + (payload.action === "rvgl" ? 120000 : 86400000)),
      },
    },
    { upsert: true, returnDocument: "after" },
  ).lean();
  if (JSON.stringify(job.payload) !== JSON.stringify(payload))
    throw Error("Operation already assigned.");
  return job;
}
/** Queue one step of a world copy. The key makes a repeated call harmless. */
export async function queueStep(owner: string, machineId: string, key: string, payload: WorldStep, expires: Date) {
  await Jobs.updateOne(
    { key, owner, machineId },
    { $setOnInsert: { payload: worldStep.parse(payload), state: "queued", expires, purgeAt: new Date(+expires + 3600_000) } },
    { upsert: true },
  );
}
export class LicensePaused extends Error {}
export async function pauseMachineJobs(owner: string) {
  await Jobs.updateMany(
    { owner, state: { $in: ["queued", "leased"] } },
    { $set: { state: "failed" }, $unset: { lease: 1, leaseEnds: 1 } },
  );
}
export async function poll(
  machineId: string,
  key: string,
  now = new Date(),
  info?: z.infer<typeof capabilities>,
  observedIp?: string,
) {
  const account = await Accounts.findOneAndUpdate(
    {
      ...machineAccessFilter(),
      machines: { $elemMatch: { id: machineId, credential: digest(key) } },
    },
    {
      $set: {
        "machines.$.observedIp": observedIp ?? null,
        "machines.$.lastSeen": now,
        "machines.$.version": info ? "pilot-2" : "pilot-1",
        "machines.$.capabilities": info ? capabilities.parse(info) : null,
      },
    },
    { returnDocument: "after" },
  ).lean();
  if (!account) {
    // A valid installation can recover after a missed renewal. Only permanent
    // revocation or invalid credentials should terminate the connector.
    if (
      await Accounts.exists({
        billingKey: { $exists: true },
        machines: { $elemMatch: { id: machineId, credential: digest(key) } },
      })
    )
      throw new LicensePaused();
    throw Error("Machine is unavailable.");
  }
  const next = () =>
    Jobs.findOne({
      owner: account.owner,
      machineId,
      expires: { $gt: now },
      state: { $in: ["queued", "leased"] },
    })
      .sort({ createdAt: 1, _id: 1 })
      .select("_id")
      .lean();
  // A world copy goes on by itself, so ask the machine about it between other work.
  let head = await next();
  if (!head && info?.worldsV1 && (await checkCopy(machineId, now))) head = await next();
  if (!head) return null;
  const job = await Jobs.findOneAndUpdate(
    {
      _id: head._id,
      owner: account.owner,
      machineId,
      expires: { $gt: now },
      $or: [{ state: "queued" }, { state: "leased", leaseEnds: { $lte: now } }],
    },
    {
      $set: {
        state: "leased",
        lease: secret(),
        leaseEnds: new Date(+now + 45000),
      },
    },
    { sort: { createdAt: 1 }, returnDocument: "after" },
  ).lean();
  if (!job) return null;
  const step = worldStep.safeParse(job.payload);
  if (step.success) {
    const extra = info?.worldsV1 ? await stepDetails(machineId, step.data, now) : null;
    if (extra) {
      const { copy, ...rest } = step.data;
      return {
        key: job.key,
        lease: job.lease,
        payload: rest.action === "status" ? rest : { ...rest, copy, ...extra },
      };
    }
    await complete(machineId, job.key, job.lease!, false, now);
    return null;
  }
  const payload = operation.parse(job.payload);
  if (
    (!managedHostAllowed(payload.game ?? "openarena", info?.system, payload.action, payload.map)) ||
    (payload.action === "rvgl" && !info?.rvglLobbyV1) ||
    (payload.action === "kick" && !info?.rosterV1) ||
    (payload.action === "key" && !info?.publicKey) ||
    (payload.mod && !info?.modsV1) ||
    (["configure", "backup", "restore"].includes(payload.action) &&
      !info?.settingsV1) ||
    (payload.room ?? 1) > (info?.rooms ?? 1) ||
    !(info?.games ?? ["openarena"]).includes(payload.game ?? "openarena")
  ) {
    await complete(machineId, job.key, job.lease!, false, now);
    return null;
  }
  return { key: job.key, lease: job.lease, payload };
}
export const report = z
  .object({
    frame: z.string().max(133336).regex(/^\/9j\/[A-Za-z0-9+/]*={0,2}$/).optional(),
    roster: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-f0-9]{32}$/),
            name: z.string().min(1).max(64),
          })
          .strict(),
      )
      .max(16)
      .optional(),
    online: z.boolean(),
    phase: z.enum(["starting", "stopping", "blocked", "failed"]).optional(),
    // Steam games download on first start and can need a password to join.
    detail: z.enum(["downloading", "disk", "download", "key"]).optional(),
    key: z.enum(["missing", "saved"]).optional(),
    mods: z
      .array(z.object({ id: modId, title: z.string().min(1).max(60), needed: z.literal(true).optional() }).strict())
      .max(40)
      .optional(),
    installing: modId.optional(),
    copy: z
      .object({
        id: z.string().uuid(),
        state: z.enum(["packing", "packed", "sending", "sent", "arriving", "arrived", "failed"]),
        bytes: z.number().int().positive().max(2 * 1024 ** 3).optional(),
        sha256: z.string().regex(/^[0-9a-f]{64}$/).optional(),
        error: z.enum(["world", "files", "size", "disk", "network", "damaged"]).optional(),
      })
      .strict()
      .optional(),
    modError: z.enum(["download", "size", "version", "unsafe", "needs", "limit", "clash", "disk"]).optional(),
    joinPassword: z.string().regex(/^[a-z]{8}$/).optional(),
    adminPassword: z.string().regex(/^[a-z]{12}$/).optional(),
    map: level.nullable(),
    port: z
      .number()
      .int()
      .refine((p) =>
        Object.values(hostGames).some(
          (g) => ("windowsPort" in g && p === g.windowsPort) ||
            (p >= g.port && p < g.port + ("rooms" in g ? g.rooms : 10)),
        ),
      )
      .optional(),
    players: z.number().int().min(0).max(24).nullable(),
    bots: z.number().int().min(0).max(24).nullable(),
    limit: z.number().int().min(1).max(24).optional(),
    savedMap: level.optional(),
    worldReady: z.boolean().optional(),
    backup: z.boolean().optional(),
    cpuCores: z.number().nonnegative().finite().optional(),
    rssMB: z.number().int().nonnegative().optional(),
    free: z.number().int().nonnegative(),
  })
  .strict()
  .refine(result => {
    if (result.frame && (!result.online || result.port !== hostGames["re-volt-rvgl:rvgl-online"].port)) return false;
    const reborn = hostGames["battlefield-1943:reborn"];
    const max = result.port && result.port >= reborn.port && result.port < reborn.port + reborn.rooms
      ? reborn.max : 16;
    return [result.limit, result.players, result.bots].every(n => n == null || n <= max);
  });
export async function partyServer(
  owner: string,
  gameSlug: string,
  key: string,
  editionSlug?: string | null,
) {
  if (
    !/^[a-z0-9-]+$/.test(gameSlug) ||
    (editionSlug != null &&
      (typeof editionSlug !== "string" || !/^[a-z0-9-]+$/.test(editionSlug)))
  )
    return null;
  const recipe = machineId(editionSlug ? gameSlug + ":" + editionSlug : gameSlug);
  if (
    !Object.hasOwn(hostGames, recipe) ||
    !z.string().uuid().safeParse(key).success
  )
    return null;
  const job = await Jobs.findOne({
    owner,
    key,
    state: "done",
    updatedAt: { $gte: new Date(Date.now() - 120000) },
  }).lean();
  if (
    !job?.output?.online ||
    job.payload.action === "rvgl" ||
    job.output.phase ||
    (job.payload.game ?? "openarena") !== recipe
  )
    return null;
  const newer = await Jobs.exists({
    owner,
    machineId: job.machineId,
    createdAt: { $gt: job.createdAt },
    "payload.game": job.payload.game,
    "payload.room": job.payload.room,
    "payload.action": { $nin: ["status", "rvgl"] },
  });
  if (newer) return null;
  const machine = (await list(owner)).machines.find(
    (m) => m.id === job.machineId,
  );
  if (!machine?.pairedAt || !("joinAddress" in machine) || !machine.joinAddress)
    return null;
  const definition = hostGames[recipe as Game];
  if (("access" in definition && !definition.access.length) ||
      (machine.capabilities && !machine.capabilities.games.includes(recipe as Game)) ||
      !managedHostAllowed(recipe as Game, machine.capabilities?.system)) return null;
  const port =
    (gameSlug === "openarena"
      ? (machine.capabilities?.basePort ?? definition.port)
      : machine.capabilities?.system === "windows" && "windowsPort" in definition
        ? definition.windowsPort : definition.port) +
    (job.payload.room ?? 1) -
    1;
  if (job.output.port !== port || job.output.limit === 1) return null;
  const host = machine.joinAddress;
  return {
    server: {
      ...("cloud" in machine && machine.cloud === "ubuntu"
        ? { orbitMachine: machine.id, accessId: randomUUID() }
        : {}),
      id: host + ":" + port,
      name: "PlayBound · " + definition.title,
      host,
      port,
      protected: false,
      mod: null,
    },
    limit: Math.min(job.output.limit ?? 16, "max" in definition ? definition.max : 16),
  };
}
export async function readJob(owner: string, machineId: string, key: string) {
  await authorize(owner, machineId);
  const job = await Jobs.findOne({ owner, machineId, key })
    .select("state output expires")
    .lean();
  if (!job) throw Error("Unknown operation.");
  const stale =
    ["leased", "queued"].includes(job.state) &&
    Number(job.expires) <= Date.now();
  return { state: stale ? "expired" : job.state, output: job.output };
}
export async function complete(
  machineId: string,
  key: string,
  lease: string,
  ok: boolean,
  now = new Date(),
  output?: z.infer<typeof report>,
) {
  const result = await Jobs.findOneAndUpdate(
    {
      machineId,
      key,
      lease,
      ...(output?.frame ? { "payload.action": "rvgl" } : {}),
      state: "leased",
      leaseEnds: { $gt: now },
      expires: { $gt: now },
    },
    {
      $set: {
        state: ok ? "done" : "failed",
        output: output ? report.parse(output) : undefined,
      },
      $unset: { lease: 1 },
    },
  );
  if (!result) throw Error("Operation is no longer active.");
  const step = worldStep.safeParse(result.payload);
  if (step.success) await settleCopy(machineId, step.data, ok ? output?.copy : undefined, now);
}
