export const periods = [7, 28, 90] as const;
export type Period = typeof periods[number];
export type View = "overview" | "journey" | "diagnostics";
export const routes = {
  overview: "/admin/analytics",
  journey: "/admin/analytics/gameplay",
  diagnostics: "/admin/analytics/content",
};

export const actions = {
  edition_launched: "Played a game",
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
};

export type GameRow = { slug: string; title: string; hours: number; launches: number };
export type Report = {
  dates: string[];
  metrics: Metric[];
  breakdown: ({ label: string; value: number; rate?: false } | { label: string; value: Point; rate: true })[];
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
