"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { PlayingNowBadge } from "@/components/ActivityStats";
import { ActivityStatsCard } from "@/components/ActivityStatsCard";
import type { EntityLiveStats, TopPlayer } from "@/lib/liveActivity";

const Live = createContext<EntityLiveStats | null>(null);

// One request feeds both displays. A slow multiplayer provider cannot hold
// the page HTML or its metadata open. The API applies catalog visibility.
export function GameLiveProvider({ slug, children }: { slug: string; children: ReactNode }) {
  const [stats, setStats] = useState<EntityLiveStats | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/launcher/live-stats?game=" + encodeURIComponent(slug), {
      signal: controller.signal, cache: "no-store",
    }).then(async response => {
      if (!response.ok) return;
      const result = await response.json();
      if (!controller.signal.aborted && result.gameSlug === slug) setStats(result);
    }).catch(() => { /* Optional counts stay hidden if unavailable. */ });
    return () => controller.abort();
  }, [slug]);
  return <Live.Provider value={stats}>{children}</Live.Provider>;
}

export function GameHeroPlayingNow() {
  const stats = useContext(Live);
  return stats ? <PlayingNowBadge count={stats.playingNow} className="border-white/15 bg-black/40 text-white" /> : null;
}

export function GameActivityDisplay({ topPlayers }: { topPlayers: TopPlayer[] }) {
  const liveStats = useContext(Live);
  if (!liveStats) return null;
  const installTotal = liveStats.installsAllTime ?? 0;
  return (
    <ActivityStatsCard
      playingNow={liveStats.playingNow}
      topPlayers={topPlayers}
      rows={[
        { label: "Players this month", value: liveStats.playersThisMonth },
        ...(liveStats.launcherPlayers
          ? [{ label: "Playing via PlayBound", value: liveStats.launcherPlayers }]
          : []),
        ...(liveStats.multiplayerPlayers > 0
          ? [{ label: "On multiplayer servers", value: liveStats.multiplayerPlayers }]
          : []),
        ...(liveStats.serverCount > 0
          ? [{ label: "Live servers", value: liveStats.serverCount }]
          : []),
        ...(installTotal > 0 ? [{ label: "Installs", value: installTotal }] : []),
        ...(liveStats.installsThisMonth > 0
          ? [{ label: "Installs this month", value: liveStats.installsThisMonth }]
          : []),
      ]}
    />
  );
}
