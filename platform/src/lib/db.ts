import mongoose from "mongoose";
import { attachDbDiagnostics } from "@/lib/dbDiagnostics";


/**
 * Global is used here to maintain a cached connection across hot reloads
 * in development. This prevents connections growing exponentially
 * during API Route usage.
 */
const cached =
  global.__mongooseCache ?? (global.__mongooseCache = { conn: null, promise: null });

async function connectOnce() {
  if (mongoose.connection.readyState === 1) {
    cached.conn = mongoose;
    return cached.conn;
  }

  const MONGODB_URI = process.env.MONGODB_URI;
  if (!MONGODB_URI || MONGODB_URI === "[SENSITIVE]" || (!MONGODB_URI.startsWith("mongodb://") && !MONGODB_URI.startsWith("mongodb+srv://"))) {
    throw new Error(
      "Please define a valid MONGODB_URI (starting with mongodb:// or mongodb+srv://) inside .env"
    );
  }

  if (cached.conn) {
    cached.conn = null;
    cached.promise = null;
  }

  if (!cached.promise) {
    // Per-instance pools stay bounded: serverless instances each own a pool.
    // 20 since the cluster upgrade (Oct 2026) raised the connection limit; 10
    // left page queries waiting behind each other on busy instances.
    // A TLS alert can also reflect a transient server/network failure; it does
    // not, by itself, establish that the database exhausted its connections.
    const opts = {
      bufferCommands: false,
      maxPoolSize: 20,
      // Each serverless instance owns its pools. Open sockets on demand instead
      // of maintaining an idle floor across every warm instance and replica.
      minPoolSize: 0,
      // The driver opens 2 connections at a time by default; a cold instance
      // serving a burst needs more without waiting on each TLS handshake.
      maxConnecting: 4,
      // Never build indexes from a live request: every cold instance sent
      // createIndexes for every model, holding connections for minutes.
      // The hourly cron api/cron/ensure-indexes creates missing ones instead.
      autoIndex: process.env.NODE_ENV !== "production" || process.env.MONGO_AUTO_INDEX === "1",
      // Model initialization otherwise issues createCollection for every model
      // on every cold instance, even when all collections already exist.
      // Index maintenance belongs to ensure-indexes; writes create new ordinary
      // collections implicitly when needed.
      autoCreate: process.env.NODE_ENV !== "production",
      // Reuse sockets during normal browsing, then release them after a lull.
      maxIdleTimeMS: 120_000,
      // Fail fast rather than piling up waiters behind an unhealthy cluster.
      serverSelectionTimeoutMS: 5_000,
      waitQueueTimeoutMS: 10_000,
      // Emits per-command timings for the slow-query log in dbDiagnostics.
      monitorCommands: true,
    };

    cached.promise = mongoose.connect(MONGODB_URI, opts);
  }

  try {
    cached.conn = await cached.promise;
    try {
      const client = cached.conn.connection.getClient();
      attachDbDiagnostics(client, client.options?.maxPoolSize ?? 0);
    } catch {
      /* diagnostics must never break a connection */
    }
  } catch (e) {
    cached.promise = null;
    cached.conn = null;
    throw e;
  }

  return cached.conn;
}

// Build-only connection retries are bounded and back off between attempts.
const CONNECT_RETRIES = 3;
const CONNECT_BACKOFF_MS = [250, 1000, 2500];

export function isRetryableConnectionError(err: unknown): boolean {
  const labels = (err as { errorLabelSet?: Set<string> })?.errorLabelSet;
  if (labels instanceof Set) {
    if (labels.has("RetryableError") || labels.has("SystemOverloadedError")) return true;
  }
  const message = err instanceof Error ? err.message : String(err);
  // Retry transient transport failures without assuming their root cause.
  return /tlsv1 alert internal error|ECONNRESET|ETIMEDOUT/i.test(message);
}

/** Availability errors can occur during checkout/queries, after connect succeeds. */
export function isDatabaseAvailabilityError(error: unknown): boolean {
  const labels = (error as { errorLabelSet?: Set<string> })?.errorLabelSet;
  if (labels instanceof Set && (labels.has("RetryableError") || labels.has("SystemOverloadedError"))) return true;
  const name = error instanceof Error ? error.name : "";
  const message = error instanceof Error ? error.message : String(error);
  return /^(Mongo|Mongoose)(ServerSelectionError|NetworkError|NetworkTimeoutError|WaitQueueTimeoutError|PoolClearedError|OperationTimeoutError)$/.test(name)
    || /tlsv1 alert internal error|server selection timed out|timed out while checking out a connection from connection pool/i.test(message);
}

/** Retry only this read-only probe, never a reconciliation with side effects. */
export async function ensureHostingDatabaseReady(): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const connection = await dbConnect();
      if (!connection.connection.db) throw new Error("Database connection unavailable");
      await connection.connection.db.command({ ping: 1 }, { timeoutMS: 2_000 });
      return;
    } catch (error) {
      if (attempt === 1 || !isDatabaseAvailabilityError(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }
}

/**
 * Connect, riding out a briefly overloaded cluster during a build.
 *
 * Retries only while prerendering. A build has time to wait and everything to
 * lose from not waiting — one refused connection fails the entire deploy. A
 * live request has the opposite shape: four attempts behind a ten-second
 * selection timeout is forty seconds a visitor spends staring at nothing, so
 * at runtime it still fails on the first refusal and lets the caller fall back
 * to cached content.
 */
type ConnectHook = () => Promise<void> | void;
const connectHooks = new Set<ConnectHook>();
const HOOK_TIMEOUT_MS = 2_000;

/**
 * Run after every successful connect (never during a build). Hooks must be
 * cheap when nothing is stale; a slow or failing hook is cut off after two
 * seconds and logged, never failing the caller's connect.
 */
export function onDbConnected(hook: ConnectHook): void {
  connectHooks.add(hook);
}

async function runConnectHooks(): Promise<void> {
  if (!connectHooks.size || process.env.NEXT_PHASE === "phase-production-build") return;
  await Promise.all(
    [...connectHooks].map((hook) =>
      Promise.race([
        Promise.resolve()
          .then(hook)
          .catch((err) => console.warn("[db] connect hook failed:", err instanceof Error ? err.message : err)),
        new Promise<void>((resolve) => setTimeout(resolve, HOOK_TIMEOUT_MS).unref?.()),
      ])
    )
  );
}

async function dbConnect() {
  const connection = await dbConnectOnly();
  await runConnectHooks();
  return connection;
}

async function dbConnectOnly() {
  const retrying = process.env.NEXT_PHASE === "phase-production-build";
  if (!retrying) return connectOnce();

  let lastError: unknown;
  for (let attempt = 0; attempt <= CONNECT_RETRIES; attempt += 1) {
    try {
      return await connectOnce();
    } catch (err) {
      lastError = err;
      if (attempt === CONNECT_RETRIES || !isRetryableConnectionError(err)) break;
      const wait = CONNECT_BACKOFF_MS[Math.min(attempt, CONNECT_BACKOFF_MS.length - 1)];
      console.warn(
        `[db] connection refused (attempt ${attempt + 1}/${CONNECT_RETRIES + 1}), retrying in ${wait}ms`
      );
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
  throw lastError;
}

export default dbConnect;
