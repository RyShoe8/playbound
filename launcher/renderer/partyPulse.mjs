// Only a server-issued shortlist goes to the ICMP bridge. The ordinary list's
// ping badges can include TCP estimates and must never enter a party vote.
export function publicIPv4(host) {
  if (typeof host !== "string" || !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return false;
  const parts = host.split(".").map(Number);
  if (parts.join(".") !== host || parts.some(n => n > 255)) return false;
  const [a,b,c] = parts;
  return a > 0 && a < 224 && a !== 10 && a !== 127 &&
    !(a === 100 && b >= 64 && b <= 127) && !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && (b === 168 || (b === 0 && [0,2].includes(c)) || (b === 88 && c === 99))) &&
    !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) &&
    !(a === 203 && b === 0 && c === 113);
}

function matches(party, round) {
  return party?.pulseAvailable && party.selection === round?.selection &&
    party.hostMode === "public" && !party.publicServer && ["ready","forming"].includes(party.status);
}

async function bounded(work, ms, fallback) {
  let timer;
  try {
    return await Promise.race([work, new Promise(resolve => {
      timer = setTimeout(() => resolve(fallback), ms);
    })]);
  } catch { return fallback; }
  finally { clearTimeout(timer); }
}

export function partyPulseClient(api, current, userId) {
  let lastRound;
  let choosing = false;
  let generation = 0;
  let pending;
  let expiry;
  const enabled = async () => Boolean(api?.pulsePings && api.partyPulse && api.experience &&
    await bounded(api.experience("pulse-enabled"), 500, false) === true);

  async function measure(round, budget) {
    budget = Math.min(1200, budget);
    if (!Array.isArray(round.candidates) || round.candidates.length > 4 || budget <= 0) return [];
    // Names go through the same one-use grant. Only the main process can
    // resolve them, and it must validate the resulting IP before pinging.
    const safe = round.candidates.filter(c => typeof c?.host === "string" &&
      (publicIPv4(c.host) || /^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/i.test(c.host)) &&
      Number.isInteger(c.port) && c.port > 0 && c.port <= 65535);
    if (!safe.length) return [];
    const hits = await bounded(api.pulsePings(safe, budget), budget, []);
    if (!Array.isArray(hits)) return [];
    return safe.flatMap(({id}) => {
      const ms = hits.find(hit => hit?.id === id)?.ms;
      return Number.isInteger(ms) && ms >= 0 && ms <= 1200 ? [{id, ms}] : [];
    });
  }

  async function respond(round) {
    const party = current();
    if (!round?.id || lastRound === round.id || !matches(party, round) ||
        party.leaderId === userId(party) || !(round.remaining > 0)) return;
    lastRound = round.id;
    const until = Date.now() + Math.min(2400, round.remaining);
    if (!await enabled() || !matches(current(), round)) return;
    // Leave time to submit the short report before the server closes voting.
    const summary = await measure(round, until - Date.now() - 100);
    if (summary.length && await enabled() && Date.now() < until && matches(current(), round)) {
      await api.partyPulse(party.id, { action: "report", id: round.id, summary });
    }
  }

  function cancel() {
    generation++;
    clearTimeout(expiry);
    pending = null;
  }

  // A host can click Start while the Ready check is still in flight. Share
  // that work, and discard it when anyone leaves, joins or changes target.
  function prepare() {
    const party = current();
    if (!matches(party, party) || party.leaderId !== userId(party)) return;
    const roster = party.members.map(m => m.userId + "/" + m.joinedAt);
    const key = JSON.stringify([party.id, party.selection, roster]);
    if (pending?.key === key && pending.until > Date.now()) return pending.work;
    cancel();
    const click = generation;
    const work = (async () => {
      if (!await enabled() || click !== generation) return;
      const start = await bounded(api.partyPulse(party.id, {
        action: "start", selection: party.selection, roster,
      }), 1500, null);
      const round = start?.pulse;
      if (!round?.id || !matches(current(), round) || click !== generation) return;
      const wait = Math.min(2400, round.remaining);
      if (!(wait > 0)) return;
      const [summary] = await Promise.all([
        measure(round, wait),
        new Promise(resolve => setTimeout(resolve, wait)),
      ]);
      return { round, summary, click };
    })().catch(() => null);
    pending = { key, work, until: Date.now() + 20000 };
    expiry = setTimeout(cancel, 20000);
    void work.then(result => {
      if (!result && pending?.work === work) cancel();
    });
    return work;
  }

  async function choose() {
    if (choosing) return;
    choosing = true;
    try {
      const vote = await prepare();
      if (!vote || !await enabled() || vote.click !== generation || !matches(current(), vote.round)) return;
      clearTimeout(expiry);
      pending = null;
      const result = await bounded(api.partyPulse(current().id, {
        action: "finish", id: vote.round.id, summary: vote.summary,
      }), 1500, null);
      return vote.click === generation ? result : null;
    } finally { choosing = false; }
  }

  return { enabled, respond, prepare, choose, cancel };
}
