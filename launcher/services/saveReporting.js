const crypto = require("crypto");

const CODES = new Set(["ENOSPC", "EACCES", "EPERM", "ENOENT", "EIO", "EBUSY", "ETIMEDOUT", "ECONNRESET", "ENOTFOUND", "INVALID_RESPONSE", "SAVE_PATH_UNKNOWN", "SAVED_GAMES_UNKNOWN"]);
const FAILURES = new Set(["unsafe-path", "too-large"]);
const BLOCKED = new Set(["SAVE_GAME_RUNNING", "SAVE_OPERATION_BUSY"]);

// Never send an exception message: filesystem and network errors can contain
// personal paths, signed URLs or credentials. Keep a correlation id for support.
function createSaveReporter({ report, context = () => ({}), log = () => {} }) {
  return function wrap(operation, handler) {
    return async function (event, gameSlug, editionSlug, ...args) {
      const started = Date.now();
      const operationId = crypto.randomUUID();
      let details = {};
      try {
        const ctx = context(gameSlug, editionSlug) || {};
        details = {
          recipeHash: crypto.createHash("sha256").update(JSON.stringify(ctx.fixes?.saves ?? null)).digest("hex").slice(0, 16),
          recipeSource: ctx.fixes?.saves === undefined ? "legacy-or-unsupported" : "catalog",
        };
      } catch { /* Diagnostics must never prevent recovery. */ }
      function emit(outcome, errorCode, error = {}) {
        if ((operation === "list" || operation === "sync-status") && outcome === "checked") return;
        const data = {
          ...details, operationId, gameSlug, editionSlug: editionSlug || "official",
          source: "launcher", phase: `saves_${operation}`, operation,
          outcome, errorCode,
          stage: ["snapshot", "archive", "extract", "restore"].includes(error.saveStage) ? error.saveStage : operation,
          httpStatus: Number.isInteger(error.httpStatus) && error.httpStatus >= 400 && error.httpStatus <= 599 ? error.httpStatus : undefined,
          durationMs: Date.now() - started,
          code: `SAVE_${operation.toUpperCase().replace(/-/g, "_")}_${errorCode || outcome.toUpperCase()}`,
          message: `Save ${operation}: ${errorCode || outcome}`,
        };
        try { log(data); } catch { /* Best effort local diagnostics. */ }
        try { Promise.resolve(report(outcome === "failed" ? "error" : "save_operation", data)).catch(() => {}); }
        catch { /* Reporting must not change the save result. */ }
      }
      try {
        const result = await handler(event, gameSlug, editionSlug, ...args);
        for (const key of ["bytes", "files", "limitBytes"]) {
          if (Number.isSafeInteger(result?.[key]) && result[key] >= 0) details[key] = result[key];
        }
        if (result?.error || FAILURES.has(result?.status)) {
          emit("failed", result?.status === "too-large" ? "SIZE_LIMIT" : result?.status === "unsafe-path" ? "UNSAFE_PATH" : "REMOTE_STATUS");
        } else {
          emit(result?.decision?.action === "conflict" ? "conflict" : result?.status || "checked");
        }
        return result;
      } catch (error) {
        if (BLOCKED.has(error?.code)) {
          emit("blocked", error.code);
          const hint = error.code === "SAVE_GAME_RUNNING"
            ? "Close the game before backing up or restoring saves."
            : "Wait for this game's other save operation to finish, then retry.";
          throw new Error(`${hint} Reference: ${operationId}`);
        }
        const code = CODES.has(error?.code) ? error.code : Number.isInteger(error?.httpStatus) ? `HTTP_${error.httpStatus}` : "FAILED";
        emit("failed", code, error);
        const hint = code === "ENOSPC" ? "There is not enough disk space. Free some space and retry." :
          code === "EACCES" || code === "EPERM" ? "The save files could not be accessed. Check permissions and retry." :
          "The operation did not complete. Retry or contact support.";
        throw new Error(`Save ${operation} failed. ${hint} Reference: ${operationId}`);
      }
    };
  };
}

module.exports = { createSaveReporter };
