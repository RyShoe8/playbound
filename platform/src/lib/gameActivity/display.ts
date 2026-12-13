import { HOUR } from "./stats";
import type { GameActivity } from "./read";

export function duration(ms: number | null) {
  if (!ms) return "—";
  if (ms < 60000) return "<1 min";
  return ms < HOUR
    ? Math.floor(ms / 60000) + " min"
    : Math.floor(ms / HOUR) + "h " + Math.floor((ms % HOUR) / 60000) + "m";
}

// Both surfaces get identical copy, dates and rounding. No user identifiers
// or the underlying activity histogram leave the API.
export function display(data: GameActivity, zone: string) {
  const { me, hour, peak, average, badges } = data;
  const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", timeZone: "UTC" });
  const date = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: zone,
  });
  const community = [
    ["Average session length", duration(average)],
    ["Peak concurrent players", peak?.toLocaleString("en-US") ?? "—"],
    [
      "Most popular time to play",
      hour === null ? "—" : clock.format(hour * HOUR) + " – " + clock.format((hour + 1) * HOUR),
    ],
  ];
  const personal = me
    ? [
        ["Sessions", String(me.sessions)],
        ["Average session", duration(me.average)],
        ["Longest session", duration(me.longest)],
        ["First played", me.first ? date.format(me.first) : "—"],
        ["Last played", me.last ? date.format(me.last) : "—"],
        ["Days played", String(me.days)],
        ["Current streak", String(me.streak) + "d"],
        ["Longest streak", String(me.best) + "d"],
        ["Favorite edition", typeof me.favorite === "string" ? me.favorite : "—"],
        ["Playtime rank", me.percentile ? "Top " + me.percentile + "%" : "—"],
      ]
    : null;
  const earned = badges.filter((b) => b.unlocked).length;
  return {
    community,
    personal,
    total: duration(me?.total ?? null),
    earned,
    badges: badges.map((b) => ({
      ...b,
      progress: !me
        ? ""
        : b.unit === "days"
          ? `Best · ${me.best}d`
          : b.unlocked
            ? ""
            : b.unit === "hours"
              ? `${Math.floor(b.value * 10) / 10} / ${b.goal} h`
              : b.unit === "parties" && b.goal > 1
                ? `${b.value} / ${b.goal}`
                : "",
    })),
  };
}
export type ActivityPanel = ReturnType<typeof display>;
