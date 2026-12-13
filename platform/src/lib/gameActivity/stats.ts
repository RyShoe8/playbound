export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
export type Play = {
  at: number;
  duration?: number;
  elapsed?: number;
  breaks?: [number, number][];
  player?: string;
  edition?: string;
  name?: string;
  offset?: number;
  party?: string;
  id?: string;
};

// Unlocked, awake portions of a session. The launcher supplies relative
// offsets, so offline delivery and client clock drift do not extend breaks.
function intervals(play: Play): [number, number][] {
  const span = play.elapsed ?? play.duration!;
  if (!Number.isSafeInteger(span) || span < play.duration! || span > 7 * DAY) return [];
  const start = play.at - span;
  if (span === play.duration) return [[start, play.at]];
  if (!Array.isArray(play.breaks)) return [];
  let cursor = 0;
  const ranges: [number, number][] = [];
  for (const gap of play.breaks) {
    if (!Array.isArray(gap)) return [];
    const [a, b] = gap;
    if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || cursor > a || a > b || b > span) return [];
    if (cursor < a) ranges.push([start + cursor, start + a]);
    cursor = b;
  }
  if (cursor < span) ranges.push([start + cursor, play.at]);
  return ranges.reduce((n, [a, b]) => n + b - a, 0) === play.duration ? ranges : [];
}

// Half-open intervals. Count a player just once even on two devices.
// One pass after sorting, with no periodic network traffic or minute sampling.
export function community(ends: Play[], since: number) {
  const edges: [number, number, string][] = [];
  const starts = new Map<number, number>();
  let total = 0,
    count = 0;
  for (const play of ends) {
    const { at, duration, player } = play;
    if (!duration || duration <= 0 || duration > DAY || at <= since) continue;
    total += duration;
    count++;
    const ranges = intervals(play);
    if (!ranges.length) continue;
    const start = ranges[0][0];
    if (player)
      for (const [from, to] of ranges) {
        if (to > since) edges.push([Math.max(from, since), 1, player], [to, -1, player]);
      }
    if (start >= since) {
      // Preserve real dates for DST and fractional-hour time zones.
      const slot = Math.floor(start / 900000) * 900000;
      starts.set(slot, (starts.get(slot) || 0) + 1);
    }
  }
  const active = new Map<string, number>();
  let peak = 0;
  for (const [, delta, player] of edges.sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    const n = (active.get(player) || 0) + delta;
    if (n) active.set(player, n);
    else active.delete(player);
    peak = Math.max(peak, active.size);
  }
  return { average: count ? total / count : null, peak: peak || null, starts: [...starts] };
}

export function popularHour(starts: number[][], zone: string) {
  const formatter = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: zone });
  const bins = Array<number>(24).fill(0);
  for (const [ts, n] of starts) bins[Number(formatter.format(ts))] += n;
  const best = Math.max(...bins);
  return best && bins.indexOf(best) === bins.lastIndexOf(best) ? bins.indexOf(best) : null;
}

export function personal(starts: Play[], ends: Play[], today: number, fallbackOffset: number) {
  const days = new Set<number>();
  const editions = new Map<string, number>();
  let total = 0,
    longest = 0,
    night = false;
  let first = Infinity,
    last = 0;
  const launched = new Set(starts.map((s) => s.id).filter(Boolean));
  const sessions = [...starts];
  for (const end of ends) {
    const duration = end.duration!;
    total += duration;
    longest = Math.max(longest, duration);
    // Credit both days when a game crosses midnight, skipping sleep.
    if (Number.isInteger(end.offset) && Math.abs(end.offset!) <= 840) {
      const shift = end.offset! * 60000;
      for (const [from, to] of intervals(end)) {
        const firstDay = Math.floor((from + shift) / DAY);
        const lastDay = Math.floor((to - 1 + shift) / DAY);
        for (let day = firstDay; day <= lastDay; day++) {
          days.add(day);
          if (from + shift < day * DAY + 5 * HOUR) night = true;
        }
      }
    }
    // Recover a missing start for an identified completed play.
    if (end.id && !launched.has(end.id)) {
      const start = intervals(end)[0]?.[0];
      if (start !== undefined) sessions.push({ ...end, at: start });
    }
  }
  for (const { at, offset, edition, name } of sessions) {
    const known = Number.isInteger(offset) && Math.abs(offset!) <= 840;
    const local = at + (known ? offset! : fallbackOffset) * 60000;
    days.add(Math.floor(local / DAY));
    if (known && local % DAY < 5 * HOUR) night = true;
    first = Math.min(first, at);
    last = Math.max(last, at);
    const label = name || edition || "Official";
    editions.set(label, (editions.get(label) || 0) + 1);
  }
  let previous = -Infinity,
    run = 0,
    best = 0;
  for (const day of [...days].sort((a, b) => a - b)) {
    run = previous === day - 1 ? run + 1 : 1;
    best = Math.max(run, best);
    previous = day;
  }
  return {
    first: last ? first : null,
    last: last || null,
    total,
    longest,
    sessions: sessions.length,
    average: ends.length ? total / ends.length : null,
    days: days.size,
    streak: previous >= today - 1 ? run : 0,
    best,
    night,
    favorite: [...editions].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    triedEdition: sessions.some((s) => !!s.edition && s.edition !== "official"),
  };
}

export function awards(p: ReturnType<typeof personal> | null, parties: number, saved: boolean) {
  function badge(icon: string, name: string, description: string, value: number, goal = 1, unit = "") {
    return { icon, name, description, value, goal, unit, unlocked: value >= goal };
  }
  const hours = (p?.total || 0) / HOUR;
  return [
    badge("🐣", "Newb", "Launch this game", Number(!!p?.sessions)),
    ...(
      [
        ["🍼", "Still a Newb", 1],
        ["🛟", "Semi Newb", 10],
        ["👌", "You're Okay", 50],
        ["😎", "Pretty Good", 100],
        ["🤌", "Nice", 250],
        ["👾", "Leet H4x", 500],
      ] as const
    ).map(([icon, name, n]) =>
      badge(icon, name, `Play for ${n} hour${n === 1 ? "" : "s"}`, hours, n, "hours"),
    ),
    badge("🔥", "Streak", "Play on two consecutive days", p?.best || 0, 2, "days"),
    badge("🪩", "In The Club", "Launch a non-default edition", Number(!!p?.triedEdition)),
    badge("💾", "Safekeeper", "Back up or upload a save", Number(saved)),
    badge("🦉", "Night Owl", "Play between midnight and 5 am local time", Number(!!p?.night)),
    ...(
      [
        ["🥳", "Partier", 1],
        ["🕺", "Clubber", 25],
        ["🎧", "Raver", 50],
        ["🐯", "Charlie Sheen", 100],
        ["🎸", "Mick Jagger", 250],
      ] as const
    ).map(([icon, name, n]) =>
      badge(icon, name, `Play together in ${n} ${n === 1 ? "party" : "parties"}`, parties, n, "parties"),
    ),
  ];
}
