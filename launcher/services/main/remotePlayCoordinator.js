"use strict";
// The local lock spans the first await of every launch. A stale completion
// must never release a newer session, even when it is for the same game.
function createReservation() {
  let owner;
  return {
    current: () => owner,
    take(kind, request) {
      if (owner) return null;
      owner = { kind, request, started: Date.now() };
      return owner;
    },
    release(ticket) {
      if (owner === ticket) owner = undefined;
    },
  };
}

function createCoordinator({
  api,
  preflight,
  busy,
  allowed,
  openSession,
  stopSession,
  launch,
  onError,
  now = Date.now,
}) {
  const lock = createReservation();
  let active = null;
  const pending = new Set();

  async function patch(row, action, extra = {}) {
    const data = { action, generation: row.generation, ...extra };
    return api(row, data);
  }

  async function finish(reason = "player_exit", ticket = active, notify = true) {
    if (!ticket || active !== ticket) return;
    if (ticket.closing) return ticket.closing;
    ticket.cancelled = true;
    ticket.bridge?.close();
    ticket.closing = (async () => {
      try {
        if (ticket.sessionPending) await ticket.sessionPending.catch(() => {});
        if (ticket.acquired) await stopSession(ticket);
      } finally {
        if (active === ticket) active = null;
        if (!ticket.starting) lock.release(ticket);
        if (notify)
          await patch(ticket.request, ticket.ready ? "finish" : "decline", { terminationReason: reason }).catch(
            () => {},
          );
      }
    })();
    return ticket.closing;
  }

  async function accept(row) {
    if (row.protocol !== 2 || row.provider !== "nightjar") return;
    if (active?.request.id === row.id || pending.has(row.id)) return;
    pending.add(row.id);
    let ticket;
    try {
      if (!allowed() || busy() || !(ticket = lock.take("remote", row))) {
        await patch(row, "decline");
        return;
      }
      active = ticket;
      ticket.starting = true;
      const check = () => {
        if (ticket.cancelled || !allowed() || ticket !== active) throw Error("HOST_CANCELLED");
      };
      if (preflight) await preflight(row);
      check();
      await patch(row, "claim");
      check();
      ticket.acquired = true;
      ticket.sessionPending = Promise.resolve(openSession(ticket));
      await ticket.sessionPending;
      check();
      await patch(row, "prepare");
      check();
      await launch(ticket);
      check();
      // Keep this same reservation until the game exits or the viewer leaves.
      await patch(row, "ready");
      check();
      ticket.lastAck = now();
      ticket.ready = true;
      return true;
    } catch (error) {
      if (!ticket?.cancelled && ![409, 410].includes(error.status)) onError(row, error);
      if (ticket) await finish("network_error", ticket);
    } finally {
      pending.delete(row.id);
      if (ticket) {
        ticket.starting = false;
        if (active !== ticket) lock.release(ticket);
      }
    }
  }

  async function tick() {
    const t = active;
    if (!t?.acquired || t.closing || t.polling) return;
    t.polling = true;
    try {
      const heartbeat = t.ready && now() - t.lastAck >= 20000;
      let result;
      try {
        result = heartbeat ? await patch(t.request, "heartbeat") : await api(t.request);
      } catch (error) {
        if (error.status !== 409 || !heartbeat) throw error;
        // A leave or quit can win the optimistic write while renewing.
        result = await api(t.request);
      }
      if (active !== t || t.closing) return;
      if (["ended", "declined"].includes(result.status)) {
        t.quit = result.intent === "quit" && t.request.protocol === 2;
        await finish("player_exit", t, false);
      } else if (heartbeat) t.lastAck = now();
    } catch (error) {
      if ([401, 403, 404, 410].includes(error.status) || now() - t.lastAck > 105000) {
        await finish("network_error", t, false);
      }
    } finally {
      t.polling = false;
    }
  }
  return { lock, accept, tick, finish, active: () => active };
}

// Do not send a quit signal by image name. A verified child is the only
// target that can be closed, and the window may still ask the player to save.
function canQuit(ticket, launch) {
  return (
    !!ticket?.quit &&
    !!launch?.child?.pid &&
    launch === ticket.launch &&
    launch.child.exitCode == null &&
    launch.child.signalCode == null &&
    !launch.child.killed &&
    /^\d{15,20}$/.test(ticket.birth || "")
  );
}

function createClient({
  api,
  create,
  open,
  progress,
  dispose = () => {},
  now = Date.now,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  let current;
  async function notify(t, action) {
    if (!t?.row) return;
    if (t.row.protocol !== 2 || t.row.provider !== "nightjar") return;
    return api(t.row, {
      generation: t.row.generation,
      action,
      ...(action === "watch" && t.metricsEnabled && t.video ? { video: t.video } : {}),
    });
  }
  async function stop(action = "leave", t = current) {
    if (!t || current !== t) return;
    t.aborted = true;
    dispose(t);
    current = null;
    if (t.row) await notify(t, action).catch(() => {});
  }
  async function run(params) {
    if (current) return { ok: false, error: "Already connecting or streaming." };
    const t = (current = { started: now() });
    try {
      progress("Connecting to your PC…");
      t.row = await create(params, t);
      if (t.row.protocol !== 2 || t.row.provider !== "nightjar")
        throw Error("Update PlayBound on both PCs before streaming.");
      if (t.aborted) {
        await notify(t, "cancel").catch(() => {});
        return { ok: false, cancelled: true };
      }
      let limit = t.started + 45000;
      while (now() < limit && current === t) {
        await wait(1500);
        if (current !== t) break;
        let row;
        try {
          row = await api(t.row);
        } catch (e) {
          if (e.status && e.status < 500) throw e;
          continue;
        }
        if (current !== t) break;
        if (["ended", "declined"].includes(row.status))
          throw Error("That PC could not start the game. Check the installation and streaming permissions.");
        if (["claimed", "preparing"].includes(row.phase) && !t.claimed) {
          t.claimed = true;
          limit = now() + 90000;
          progress("Starting the game…");
        }
        if (row.provider !== "nightjar" || row.generation !== t.row.generation)
          throw Error("Streaming session changed.");
        if (row.phase === "claimed" && !t.opening) {
          t.opening = true;
          progress("Opening Nightjar…");
          await open(row, params, t);
          if (current !== t) break;
        }
        if (row.status === "ready" && t.opening) {
          t.opened = true;
          t.lastAck = now();
          if (t.seen) await frame(t);
          return { ok: true };
        }
      }
      if (current !== t) return t.reason ? { ok: false, error: t.reason } : { ok: false, cancelled: true };
      throw Error("The host did not answer in time.");
    } catch (e) {
      if (current !== t) return { ok: false, cancelled: true };
      await stop("cancel", t);
      return { ok: false, error: e.message };
    }
  }
  async function frame(t = current) {
    if (!t?.opening || t !== current || t.sent) return;
    t.seen = true;
    if (!t.opened) return;
    t.sent = true;
    try {
      await notify(t, "frame");
      t.playing = true;
    } catch {
      t.sent = false;
    }
  }
  async function watch() {
    const t = current;
    if (!t?.opened || t.watching) return;
    t.watching = true;
    try {
      if (t.seen && !t.sent) await frame(t);
      const beat = t.row.protocol === 2 && now() - t.lastAck >= 20000;
      let data;
      try {
        data = beat ? await notify(t, "watch") : await api(t.row);
      } catch (error) {
        if (!beat || error.status !== 409) throw error;
        data = await api(t.row);
      }
      if (current !== t) return;
      if (beat) {
        t.lastAck = now();
        t.metricsEnabled = data?.metricsEnabled === true;
      }
      if (data?.phase === "interrupted" && t.playing) await notify(t, "resume");
      if (["declined", "ended"].includes(data?.status)) return "ended";
    } catch (e) {
      if ([401, 403, 404, 410].includes(e.status) || now() - t.lastAck > 105000) return "ended";
    } finally {
      t.watching = false;
    }
  }
  return { run, stop, watch, frame, current: () => current };
}
module.exports = { createCoordinator, createClient, canQuit };
