"use client";


import { PeriodStatTile } from "@/components/ui/bits";

export type Population = {
  current: number | null;
  periods: { day: number; dayPrev: number; week: number; weekPrev: number; month: number; monthPrev: number };
};

export function CommunityPlayersCard({ population }: { population?: Population }) {
  return <div className="min-w-0"><PeriodStatTile
    label="Players Online"
    primary={population ? population.current == null ? "—" : String(population.current) : "—"}
    hint="Community servers · peak players by period"
    periods={population?.periods}
  /></div>;
}
