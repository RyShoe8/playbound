/** Apply one reviewed catalog patch, then let the Action clear its pending file. */
import { isDeepStrictEqual } from "node:util";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { launchFixesSchema } from "../src/lib/launchFixes";
import { gameControlsSchema } from "../src/lib/controls/schema";
import { catalogIntegrationsSchema, originalMultiplayerSchema, playerCounterConfigSchema } from "../src/lib/integrations/catalogConfig";

type Kind = "game" | "edition" | "mod";
type Fields = Record<string, unknown>;
type Operation = { kind: Kind; key: string; expected: Fields; set: Fields; requireStatus?: "draft" };
type Wave = { id: string | null; operations: Operation[] };

const PENDING_PATH = resolve(process.cwd(), "scripts/catalog-wave.pending.json");
const FORBIDDEN_FIELDS = new Set([
  "_id", "id", "slug", "gameSlug", "createdAt", "updatedAt", "__v",
  "status", "published", "publishedAt", "managedBy", "mediaLayout", "mediaUndo",
]);

/** A slug is identity, so changing one is named here on purpose, not left to a wave file. */
const SLUG_RENAMES = new Set(["edition:team-fortress-2/tf2-classic"]);

/**
 * The two status moves a wave may make. Both stay out of the public catalog:
 * an unpublished game becomes visible to admins and testers, and a hidden
 * edition becomes installable for them. Publishing sends announcements, so it
 * stays in the admin.
 */
function isTestingMove(kind: unknown, from: unknown, to: unknown): boolean {
  return kind === "game" ? (from === "draft" || from === "watchlist") && to === "testing"
    : kind === "edition" && from === "coming_soon" && to === "active";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Missing, null, "" and [] all mean "nothing here". The CMS saves blank fields
 * as "" while the public API omits them, so a reviewer cannot tell them apart,
 * and none of them holds anything a wave could overwrite.
 */
export function isEmptyValue(value: unknown): boolean {
  return value === null || value === undefined || value === "" ||
    (Array.isArray(value) && value.length === 0);
}

function same(a: unknown, b: unknown): boolean {
  if (isEmptyValue(a) && isEmptyValue(b)) return true;
  // Lean Mongo documents contain Dates/ObjectIds; the manifest is plain JSON.
  return isDeepStrictEqual(JSON.parse(JSON.stringify(a ?? null)), b ?? null);
}

/** One answer in a game's FAQ, so a correction leaves the other entries alone. */
const FAQ_ANSWER = /^faq\.\d{1,2}\.a$/;

function atPath(row: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce<unknown>((value, part) =>
    isRecord(value) ? value[part]
      : Array.isArray(value) && /^\d{1,2}$/.test(part) ? value[Number(part)] : undefined, row);
}

/**
 * The write guard. An empty expected value matches exactly the empty form just
 * read from this record, because Mongoose casts query values to the field's
 * type and rejects "" on a subdocument or [] on a string.
 */
export function expectedFilter(expected: Record<string, unknown>, current: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(expected).map(([field, value]) => {
    const stored = atPath(current, field);
    // Preflight compares object values independently of key order, but Mongo's
    // embedded-document equality includes BSON field order. Guard with the
    // exact snapshot read above, not the manifest's reordered JSON object.
    // Any concurrent change still fails this compare-and-set.
    const guard = isEmptyValue(value) ? stored ?? null
      : value !== null && typeof value === "object" && stored !== undefined ? stored : value;
    // Mongoose casts arrays under Mixed paths to implicit $in. An empty
    // list would never match and a partial overlap could pass the guard.
    return [field, Array.isArray(guard) ? { $eq: guard } : guard];
  }));
}

function safeValue(value: unknown): boolean {
  if (Array.isArray(value)) return value.every(safeValue);
  if (isRecord(value)) return Object.entries(value).every(([key, part]) =>
    /^[A-Za-z][A-Za-z0-9_]*$/.test(key) && !["__proto__", "constructor", "prototype"].includes(key) && safeValue(part));
  return value === null || typeof value === "string" || typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value));
}

export function parseWave(raw: unknown): Wave {
  if (!isRecord(raw) || Object.keys(raw).sort().join(",") !== "id,operations" || !Array.isArray(raw.operations)) {
    throw new Error("Catalog wave must contain only id and operations");
  }
  if (raw.operations.length === 0) {
    if (raw.id !== null) throw new Error("Empty catalog wave must have a null id");
    return { id: null, operations: [] };
  }
  if (typeof raw.id !== "string" || !/^[a-z0-9][a-z0-9-]{5,79}$/.test(raw.id)) {
    throw new Error("Active catalog wave needs a unique lowercase id");
  }
  if (raw.operations.length > 50) throw new Error("Catalog wave is limited to 50 named records");
  const seen = new Set<string>();
  for (const op of raw.operations) {
    if (!isRecord(op) || !["expected,key,kind,set", "expected,key,kind,requireStatus,set"].includes(Object.keys(op).sort().join(",")) ||
      !["game", "edition", "mod"].includes(String(op.kind)) ||
      typeof op.key !== "string" ||
      !(op.kind === "edition" ? /^[a-z0-9-]+\/[a-z0-9-]+$/.test(op.key) : /^[a-z0-9-]+$/.test(op.key)) ||
      !isRecord(op.expected) || !isRecord(op.set) ||
      ("requireStatus" in op && (op.kind !== "game" || op.requireStatus !== "draft"))) {
      throw new Error("Each operation must name one game, edition, or mod with expected and set objects");
    }
    const identity = `${op.kind}:${op.key}`;
    if (seen.has(identity)) throw new Error(`Duplicate catalog target ${identity}`);
    seen.add(identity);
    const fields = Object.keys(op.set);
    if (fields.length === 0 || fields.length > 40 ||
      fields.sort().join(",") !== Object.keys(op.expected).sort().join(",")) {
      throw new Error(`${identity}: expected must name exactly the fields being set`);
    }
    for (const field of fields) {
      if (op.kind === "game" && FAQ_ANSWER.test(field)) {
        // The old answer is the guard that the index still names the reviewed entry.
        if (![op.expected[field], op.set[field]].every(value => typeof value === "string" && value.trim()) || "faq" in op.set) {
          throw new Error(`${identity}: ${field} needs the full old and new answers`);
        }
        if (op.expected[field] === op.set[field]) throw new Error(`${identity}: ${field} has no change`);
        continue;
      }
      if (field === "status") {
        if (!isTestingMove(op.kind, op.expected.status, op.set.status)) {
          throw new Error(`${identity}: forbidden status change`);
        }
        continue;
      }
      const parts = field.split(".");
      if (parts.some((part) => !/^[A-Za-z][A-Za-z0-9_]*$/.test(part)) ||
        (parts.some((part) => FORBIDDEN_FIELDS.has(part)) && !(field === "slug" && SLUG_RENAMES.has(identity)))) {
        throw new Error(`${identity}: forbidden field ${field}`);
      }
      if (fields.some((other) => other !== field && other.startsWith(`${field}.`))) {
        throw new Error(`${identity}: overlapping fields ${field}`);
      }
      if (same(op.expected[field], op.set[field])) {
        throw new Error(`${identity}: ${field} has no change`);
      }
      if (!safeValue(op.expected[field]) || !safeValue(op.set[field])) {
        throw new Error(`${identity}: ${field} contains an unsafe value`);
      }
    }
  }
  return raw as Wave;
}

export function filterFor(op: Operation) {
  const moves = "status" in op.set;
  return op.kind === "edition"
    ? { gameSlug: op.key.split("/")[0], slug: op.key.split("/")[1], ...(moves ? { visibility: "hidden" } : {}) }
    : { slug: op.key, ...(op.requireStatus ? { status: op.requireStatus } : {}), ...(moves ? { published: { $ne: true } } : {}) };
}

/** Validate only reviewed fields, offline, before any record can be written. */
export async function validateWaveValues(wave: Wave): Promise<void> {
  const problems: string[] = [];
  for (const op of wave.operations) {
    const Model = op.kind === "game"
      ? (await import("../src/lib/models/CatalogGame")).default
      : op.kind === "edition"
        ? (await import("../src/lib/models/Edition")).default
        : (await import("../src/lib/models/CatalogMod")).default;
    try {
      // FAQ answers were checked as text in parseWave and have no schema path of their own.
      const fields = Object.keys(op.set).filter(field => !(op.kind === "game" && FAQ_ANSWER.test(field)));
      for (const field of fields) {
        const playerCounter = op.kind === "game" && field === "integrations.playerCounter";
        const originalMultiplayer = op.kind === "game" && field === "integrations.originalMultiplayer";
        const pendingServer = op.kind === "game" && field === "integrations.dedicatedServerPending";
        const lanParty = op.kind === "game" && [
          "integrations.party", "integrations.multiplayer.virtualLan", "integrations.multiplayer.notes",
        ].includes(field);
        if (lanParty) {
          const { party, multiplayer } = catalogIntegrationsSchema.parse({
            party: op.set["integrations.party"],
            multiplayer: {
              adapterType: "official",
              virtualLan: op.set["integrations.multiplayer.virtualLan"],
              notes: op.set["integrations.multiplayer.notes"],
            },
          });
          const lan = multiplayer?.virtualLan;
          const prior = op.expected["integrations.multiplayer.virtualLan"];
          // Replace reviewed discovery text only, preserving any host settings.
          const plainSteps = isRecord(prior) && Object.keys(prior).length === 1 &&
            Array.isArray(prior.inGameSteps) && prior.inGameSteps.every(step => typeof step === "string");
          if (!same(op.expected["integrations.party"], { enabled: false }) ||
              (prior !== null && !plainSteps) ||
              typeof op.expected["integrations.multiplayer.notes"] !== "string" ||
              !multiplayer?.notes?.trim() || !party?.enabled || !lan?.baseOnly ||
              lan.requiresBroadcast !== false || lan.adapterFile !== undefined || lan.hostPort !== undefined ||
              (lan.inGameSteps?.length ?? 0) < 2) {
            throw new Error("Expected paired original-client LAN instructions and party enablement");
          }
        }
        const clientSteps = op.kind === "game" && field === "integrations.multiplayer.client.inGameSteps";
        if (clientSteps) {
          for (const steps of [op.expected[field], op.set[field]]) {
            if (!Array.isArray(steps) || steps.length < 2) throw new Error("Expected existing and replacement client instructions");
            catalogIntegrationsSchema.parse({ multiplayer: { adapterType: "official", client: { inGameSteps: steps } } });
          }
        }
        const integrationChild = playerCounter || originalMultiplayer || pendingServer || lanParty || clientSteps;
        if (field.startsWith("integrations.") && !integrationChild) throw new Error(`Unknown schema field ${field}`);
        const installPaths = op.kind === "game" && field === "launcherInstall.fixes.extraExePaths";
        if (!Model.schema.path(field) && !integrationChild && !installPaths) throw new Error(`Unknown schema field ${field}`);
        if (installPaths) launchFixesSchema.parse({ extraExePaths: op.set[field] });
        // Allow these exact Mixed children so a correction preserves all
        // unrelated multiplayer, save, and party integrations.
        if (playerCounter && op.set[field] !== null) playerCounterConfigSchema.parse(op.set[field]);
        if (originalMultiplayer && op.set[field] !== null) originalMultiplayerSchema.parse(op.set[field]);
        if (pendingServer) {
          // Update an existing blocker without adding or removing a hosting restriction.
          for (const text of [op.expected[field], op.set[field]]) {
            if (typeof text !== "string" || !text.trim()) throw new Error("Expected an existing and a replacement hosting note");
            catalogIntegrationsSchema.parse({ dedicatedServerPending: text });
          }
        }
        // A stored block that fails its schema is dropped whole when read, so
        // one typo would silently switch off every integration on the game.
        if (op.kind === "game" && field === "integrations" && op.set[field] !== null) catalogIntegrationsSchema.parse(op.set[field]);
        if (op.kind === "game" && field === "controls.schemes") gameControlsSchema.parse({ schemes: op.set[field] });
        // Mongoose Mixed paths cannot validate the launcher's operation schema.
        // Check supplied fixes explicitly without hydrating or replacing any
        // untouched catalog fields. Unknown save capabilities must fail here.
        const value = op.set[field];
        if (field === "installConfig.playbound_installer.fixes.editionChoice" && value != null) {
          launchFixesSchema.parse({ editionChoice: value });
        }
        const fixes = field === "launcherInstall.fixes" || field === "installConfig.playbound_installer.fixes"
          ? value
          : field === "launcherInstall" || field === "installConfig.playbound_installer"
            ? atPath(isRecord(value) ? value : {}, "fixes")
            : field === "installConfig"
              ? atPath(isRecord(value) ? value : {}, "playbound_installer.fixes")
              : undefined;
        if (fixes != null) launchFixesSchema.parse(fixes);
      }
      const candidate = new Model();
      candidate.set(Object.fromEntries(fields.map(field => [field, op.set[field]])), undefined, { strict: "throw" });
      await candidate.validate(fields);
    } catch (error) {
      problems.push(`${op.kind}:${op.key}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (problems.length) throw new Error(`Catalog wave schema validation failed before writes:\n${problems.join("\n")}`);
}

// Optional integration children must be absent when cleared. A literal null
// invalidates the strict integration schema, hiding unrelated sibling settings.
export function installPathsPatch(op: Operation, current: Record<string, unknown>): Operation {
  const key = "launcherInstall.fixes.extraExePaths";
  if (op.kind !== "game" || !Object.hasOwn(op.set, key)) return op;
  const install = current.launcherInstall;
  if (!isRecord(install) || install.enabled !== true || install.kind !== "external") {
    throw new Error(op.key + ": review the current store install before adding paths");
  }
  // Only initialize a null/missing fixes block. If a save rule or any other
  // fix appears between the read and update, the parent guard fails closed.
  if (install.fixes != null) {
    if (!isRecord(install.fixes)) throw new Error(op.key + ": invalid existing fixes");
    return op;
  }
  if (op.expected[key] !== null) throw new Error(op.key + ": expected an existing path rule");
  const set = { ...op.set }, expected = { ...op.expected };
  delete set[key];
  delete expected[key];
  return { ...op, expected: { ...expected, "launcherInstall.fixes": null },
    set: { ...set, "launcherInstall.fixes": { extraExePaths: op.set[key] } } };
}

export function hardwarePatch(op: Operation, current: Record<string, unknown>): Operation {
  // Mongo cannot set a dotted subfield under an explicit null. Initialize
  // only the empty document and guard the parent against concurrent edits.
  const key = "hardwareRequirements.min";
  if (op.kind !== "game" || current.hardwareRequirements !== null ||
      !isRecord(op.set[key]) || op.expected[key] !== null) return op;
  const set = { ...op.set }, expected = { ...op.expected };
  delete set[key];
  delete expected[key];
  if (Object.keys(set).some(k => k === "hardwareRequirements" || k.startsWith("hardwareRequirements."))) {
    throw new Error("Review the full hardware requirements object when setting multiple tiers under null");
  }
  return { ...op, expected: { ...expected, hardwareRequirements: null }, set: { ...set, hardwareRequirements: { min: op.set[key] } } };
}

// The editor displays an empty list for both null controls and an object
// without schemes. Only the former needs a guarded parent initialization.
export function controlsPatch(op: Operation, current: Record<string, unknown>): Operation {
  const key = "controls.schemes";
  const schemes = op.set[key];
  if (op.kind !== "game" || current.controls !== null || !Array.isArray(schemes) ||
      !isEmptyValue(op.expected[key])) return op;
  const set = { ...op.set }, expected = { ...op.expected };
  delete set[key];
  delete expected[key];
  if (Object.keys(set).some(k => k === "controls" || k.startsWith("controls."))) {
    throw new Error("Review all controls together when initializing multiple fields under null");
  }
  return { ...op, expected: { ...expected, controls: null }, set: { ...set, controls: { schemes } } };
}

// Older games store a null here, and Mongo cannot set a dotted field under it.
export function communityLinksPatch(op: Operation, current: Record<string, unknown>): Operation {
  const prefix = "communityLinks.officialDiscord.";
  const keys = Object.keys(op.set).filter(key => key.startsWith(prefix));
  if (op.kind !== "game" || current.communityLinks !== null || keys.length === 0) return op;
  const set = { ...op.set }, expected = { ...op.expected };
  for (const key of keys) {
    delete set[key];
    delete expected[key];
  }
  const officialDiscord = Object.fromEntries(keys.map(key => [key.slice(prefix.length), op.set[key]]));
  return { ...op, expected: { ...expected, communityLinks: null }, set: { ...set, communityLinks: { officialDiscord } } };
}

export function catalogFieldUpdate(fields: Fields) {
  if (fields["integrations.playerCounter"] !== null) return { $set: fields };
  const rest = { ...fields };
  delete rest["integrations.playerCounter"];
  return {
    ...(Object.keys(rest).length ? { $set: rest } : {}),
    $unset: { "integrations.playerCounter": 1 as const },
  };
}

export async function parsePendingWave(raw: unknown) {
  if (isRecord(raw) && raw.mode === "insert-only") {
    if (!safeValue(raw)) throw new Error("Unsafe insert-only catalog input");
    return (await import("./catalog-wave-additions")).parseAdditions(raw);
  }
  return parseWave(raw);
}

async function main() {
  const command = process.argv[2];
  if ((command !== "--check" && command !== "--apply") || process.argv.length !== 3) {
    throw new Error("Use --check or --apply. The pending file is the only catalog wave input.");
  }
  const wave = await parsePendingWave(JSON.parse(readFileSync(PENDING_PATH, "utf8")));
  if (wave.operations.length === 0) {
    console.log("Catalog wave empty: no updates pending.");
    return;
  }
  console.log(`Catalog wave ${wave.id}: ${wave.operations.length} named record(s)`);
  if ("mode" in wave) {
    const { prepareAdditions, insertAdditions } = await import("./catalog-wave-additions");
    const batch = await prepareAdditions(wave);
    for (const op of wave.operations) console.log("expected absent", op.kind, op.key);
    const { mediaRows } = await import("../src/lib/integrations/media");
    const { draftLayout, editionLayout } = await import("../src/lib/artwork/intake");
    // Preview the same choices as Status without expanding the reviewed insert.
    const games = batch.games.map(doc => doc.toObject());
    const editions = batch.editions.map(doc => doc.toObject());
    const parents = new Set([...games.map(g => g.slug), ...editions.map(e => e.gameSlug)]);
    for (const slug of parents) {
      const game = games.find(g => g.slug === slug);
      const family = editions.filter(e => e.gameSlug === slug);
      const base = game ? { ...game, mediaLayout: draftLayout(game) } : { slug, title: slug };
      const rows = mediaRows(base as import("../src/lib/data/types").Game,
        family.map(e => ({ ...e, id: String(e._id), mediaLayout: editionLayout(e) })) as import("../src/lib/editionTypes").Edition[]);
      for (const row of rows.slice(game ? 0 : 1)) {
        console.log("Media", slug, row.name, row.source, row.card || "no card", row.count, "screenshots",
          row.shared ? "shared with " + row.shared : "", row.gaps.join(", "));
      }
    }
    if (command === "--check") return;
    const uri = process.env.MONGODB_URI;
    if (process.env.GITHUB_ACTIONS !== "true" || process.env.GITHUB_REF !== "refs/heads/main" ||
        process.env.GITHUB_EVENT_NAME !== "push" || process.env.GITHUB_WORKFLOW !== "Apply catalog wave" ||
        !uri || !/^mongodb(\+srv)?:\/\//.test(uri)) {
      throw new Error("Insert-only apply requires the catalog wave Action on main");
    }
    const mongoose = (await import("mongoose")).default;
    try {
      await mongoose.connect(uri, { autoCreate: false, autoIndex: false });
      const result = await insertAdditions(batch);
      console.log(wave.id, "inserted and verified", result.insertedGames.length, "games,", result.insertedEditions.length, "editions and", result.insertedMods.length, "mods");
      for (const slug of result.existingGames) console.log("preserved game", slug);
      for (const key of result.existingEditions) console.log("preserved edition", key);
      for (const slug of result.existingMods) console.log("preserved mod", slug);
    } finally {
      await mongoose.disconnect();
    }
    return;
  }
  await validateWaveValues(wave);
  if (command === "--check") return;
  if (process.env.GITHUB_ACTIONS !== "true" || !/^mongodb(\+srv)?:\/\//.test(process.env.MONGODB_URI ?? "")) {
    throw new Error("Catalog wave apply requires GitHub Actions and its configured MongoDB URI");
  }

  const dbConnect = (await import("../src/lib/db")).default;
  const CatalogGame = (await import("../src/lib/models/CatalogGame")).default;
  const Edition = (await import("../src/lib/models/Edition")).default;
  const CatalogMod = (await import("../src/lib/models/CatalogMod")).default;
  const mongoose = (await import("mongoose")).default;
  try {
  await dbConnect();

  const read = async (op: Operation): Promise<Record<string, unknown> | null> => {
    const filter = filterFor(op);
    if (op.kind === "game") return await CatalogGame.findOne(filter).lean() as Record<string, unknown> | null;
    if (op.kind === "edition") return await Edition.findOne(filter).lean() as Record<string, unknown> | null;
    return await CatalogMod.findOne(filter).lean() as Record<string, unknown> | null;
  };

  // Check every target before the first write. A changed Admin value blocks
  // the wave instead of allowing the old patch to overwrite that person's edit.
  const pending: { op: Operation; current: Record<string, unknown> }[] = [];
  // Every stale target is reported at once, with the stored value, so one
  // failed run is enough to correct the wave rather than one game per run.
  const stale: string[] = [];
  for (const op of wave.operations) {
    const current = await read(op);
    if (!current) throw new Error(`${op.kind}:${op.key} does not exist; no upsert allowed`);
    if ("integrations.multiplayer.virtualLan" in op.set) {
      const cfg = catalogIntegrationsSchema.parse(current.integrations);
      const adapter = cfg.multiplayer;
      if (!adapter || !["official", "virtual-lan"].includes(adapter.adapterType) || adapter.host || adapter.selfHost ||
          cfg.clientHosting?.verified === false || adapter.client?.launchArguments?.length) {
        stale.push(op.key + ": review the existing adapter " + JSON.stringify({
          type: adapter?.adapterType, host: !!adapter?.host, selfHost: !!adapter?.selfHost,
          clientHosting: cfg.clientHosting?.verified, arguments: adapter?.client?.launchArguments?.length,
        }));
      }
    }
    const fields = Object.keys(op.set);
    if (fields.every((field) => same(atPath(current, field), op.set[field]))) {
      console.log(`already applied ${op.kind}:${op.key}`);
      continue;
    }
    const changed = fields.filter((field) => !same(atPath(current, field), op.expected[field]));
    if (changed.length > 0) {
      const stored = Object.fromEntries(changed.map((field) => [field, atPath(current, field)]));
      stale.push(`${op.kind}:${op.key} changed since review at [${changed.join(", ")}]; stored ${JSON.stringify(stored)}`);
      continue;
    }
    const scoped = installPathsPatch(op, current);
    pending.push({ op: communityLinksPatch(controlsPatch(hardwarePatch(scoped, current), current), current), current });
  }
  if (stale.length > 0) {
    for (const line of stale) console.error(`Error: ${line}`);
    throw new Error(`${stale.length} target(s) changed since review; wave stopped without overwriting Admin data`);
  }

  for (const { op, current } of pending) {
    const filter = { ...filterFor(op), ...expectedFilter(op.expected, current) };
    // The admin's status control stamps this too, so its lists sort the same.
    const update = catalogFieldUpdate(op.kind === "game" && "status" in op.set
      ? { ...op.set, adminUpdatedAt: new Date() } : op.set);
    const options = { upsert: false, runValidators: true, timestamps: false };
    const result = op.kind === "game"
      ? await CatalogGame.updateOne(filter, update, options)
      : op.kind === "edition"
        ? await Edition.updateOne(filter, update, options)
        : await CatalogMod.updateOne(filter, update, options);
    if (result.matchedCount !== 1) {
      throw new Error(`${op.kind}:${op.key} changed during apply; remaining operations stopped`);
    }
    console.log(`patched ${op.kind}:${op.key} fields=[${Object.keys(op.set).join(", ")}]`);
  }
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error); process.exitCode = 1; });
}
