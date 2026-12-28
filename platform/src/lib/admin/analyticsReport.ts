export const periods = [7, 28, 90] as const;
export type Period = typeof periods[number];
export type View = "overview" | "journey" | "diagnostics";
export function periodFor(value?: string): Period {
  return periods.find(p => String(p) === value) ?? 28;
}
export const periodLabel = (days: Period) => days === 90 ? "3 months" : days + " days";
export const routes = {
  subscriptions: "/admin/analytics/subscriptions",
  people: "/admin/analytics/people",
  campaigns: "/admin/analytics/campaigns",
  overview: "/admin/analytics",
  journey: "/admin/analytics/gameplay",
  diagnostics: "/admin/analytics/content",
};

export const actions = {
  edition_launched: "Played a game",
  game_started: "Played a game",
  edition_installed: "Installed content",
  party_created: "Hosted or joined a party",
  party_joined: "Hosted or joined a party",
  friend_request_accepted: "Accepted a friend",
  discussion_created: "Posted or replied",
  discussion_reply: "Posted or replied",
} as const;

export const mobileSurfaces = [
  "mobile_cta", "install_tab_mobile", "library_mobile", "library_mobile_install", "library_install",
];

export type Point = number | null;
export type Metric = {
  key: string;
  label: string;
  description: string;
  // Both series and totals are oldest first. Null means no denominator or missing coverage.
  daily: Point[];
  totals: [Point, Point];
  lag?: number;
  rate?: boolean;
  unit?: "usd" | "minutes" | "hours";
  group?: string;
};

export type GameRow = { slug: string; title: string; hours: number; launches: number; previousHours: number; previousLaunches: number };
export type Report = {
  dates: string[];
  metrics: Metric[];
  breakdown: ({ label: string; value: number; previous?: number; rate?: false } | { label: string; value: Point; rate: true })[];
  games?: GameRow[];
  cohorts?: { label: string; eligible: number; converted: number; lag: number }[];
  generatedAt: string;
};

export function percent(part: number, total: number) {
  return total > 0 ? 100 * part / total : null;
}

export function additive(key: string, label: string, description: string, daily: Point[]): Metric {
  const n = daily.length / 2;
  const sum = (values: Point[]) => values.includes(null) ? null : values.reduce<number>((s, v) => s + (v ?? 0), 0);
  return { key, label, description, daily, totals: [sum(daily.slice(0, n)), sum(daily.slice(n))] };
}

export function formatValue(v: Point, metric: Pick<Metric, "unit" | "rate">) {
  if (v === null) return "—";
  if (metric.rate) return v.toFixed(1) + "%";
  if (metric.unit === "usd") return v.toLocaleString("en-US", { style: "currency", currency: "USD" });
  if (metric.unit === "minutes") {
    const seconds = Math.round(v * 60), minutes = Math.floor(seconds / 60);
    return minutes < 60 ? (minutes ? minutes + "m " : "") + seconds % 60 + "s" : Math.floor(minutes / 60) + "h " + minutes % 60 + "m";
  }
  if (metric.unit === "hours") return (v > 0 && v < 0.1 ? "<0.1" : v.toLocaleString("en-US", { maximumFractionDigits: 1 })) + " h";
  return v.toLocaleString("en-US");
}

export function changeLabel([before, now]: Metric["totals"], rate = false) {
  if (before === null || now === null) return "—";
  if (!rate && !before && now) return now > 0 ? "New" : "Below zero";
  const delta = rate ? now - before : before ? 100 * (now - before) / Math.abs(before) : 0;
  return (delta > 0 ? "+" : "") + delta.toFixed(1) + (rate ? " pp" : "%");
}

export function ratio(key: string, label: string, description: string, numerators: number[], denominators: number[], minutes = false): Metric {
  const average = (value: number, count: number) => count ? value / count * (minutes ? 60 : 100) : null;
  const n = numerators.length / 2;
  const sum = (data: number[], offset: number) => data.slice(offset, offset + n).reduce((a,b) => a+b, 0);
  const total = (offset: number) => average(sum(numerators, offset), sum(denominators, offset));
  return { key, label, description, daily: numerators.map((v,i) => average(v, denominators[i])),
    totals: [total(0), total(n)], ...(minutes ? {unit: "minutes"} : { rate: true }) };
}
