"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LocalTime } from "@/components/LocalTime";
import type { CampaignNext } from "@/lib/events/campaignNext.server";
import { MissionReady } from "./CampaignDesk";
import { InvitePlayers, campaignRequest } from "./CampaignInvite";

/** Three evenings in the player's own time, for when nobody saved their usual play times. */
export function eveningTimes(now = new Date(), skip: string[] = []): string[] {
  const taken = new Set(skip.map(time => new Date(time).toDateString()));
  const times: string[] = [];
  for (let ahead = 0; times.length < 3 - skip.length && ahead < 10; ahead++) {
    const evening = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead, 20);
    if (+evening < +now + 3600_000 || taken.has(evening.toDateString())) continue;
    times.push(evening.toISOString());
  }
  return times;
}
/** "2026-12-24T20:00" in local time, as a datetime field wants it. */
function fieldTime(date: Date) {
  return new Date(+date - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
function usualTime(iso: string) {
  const at = new Date(iso);
  return { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", day: at.getDay(), startMinute: at.getHours() * 60 + at.getMinutes() };
}

/** Pick one of three times, or type another. */
export function PickTime({ target, title, suggested, hasUsualTimes, others, onPlanned }: {
  target: { id: string } | { game: string; campaign?: string }; title: string; suggested: string[]; hasUsualTimes: boolean; others: string[];
  onPlanned: (startsAt: string) => void;
}) {
  const [now] = useState(() => new Date());
  const times = [...suggested, ...eveningTimes(now, suggested)].sort();
  const [picked, pick] = useState("");
  const [usual, setUsual] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const other = !!picked && !times.includes(picked);
  async function save() {
    setBusy(true);
    setError("");
    try {
      const done = await campaignRequest<{ startsAt: string }>({ action: "plan", ...target, startsAt: picked, ...(usual && !hasUsualTimes ? { usual: usualTime(picked) } : {}) });
      onPlanned(done.startsAt);
    } catch (failure) { setError((failure as Error).message); setBusy(false); }
  }
  return <div className="pb-next-time" role="group" aria-label={"Pick a time for " + title}>
    <p>{suggested.length ? others.length ? "Times that fit the play times you’ve all saved." : "From your usual play times." : "Pick an evening, or another time."}</p>
    <div className="pb-next-times">{times.map(time => <button type="button" key={time} aria-pressed={picked === time} onClick={() => pick(time)}>
      <LocalTime value={time} mode="event" /></button>)}</div>
    <label>Another time<input type="datetime-local" min={fieldTime(now)} value={other ? fieldTime(new Date(picked)) : ""}
      onChange={event => { const at = new Date(event.target.value); pick(Number.isNaN(+at) ? "" : at.toISOString()); }} /></label>
    {!hasUsualTimes && <label className="pb-recap-consent"><input type="checkbox" checked={usual} onChange={event => setUsual(event.target.checked)} />
      Make this my usual time. Friends see it as a time you like to play.</label>}
    <button type="button" className="new-button primary" disabled={!picked || busy} onClick={() => void save()}>{busy ? "Saving…" : "Plan " + title}</button>
    <small role="status">{error || (others.length ? others.join(" and ") + " will be told, and you’ll all be reminded." : "We’ll remind you the day before, an hour before and when it starts.")}</small>
  </div>;
}

/** What to do after a mission: pick a time, wait for people now, or keep going. */
export function NextMission({ id, gameSlug, next, member, onAdvance }: { id: string; gameSlug: string; next: number; member: boolean; onAdvance: () => void }) {
  const router = useRouter();
  const [info, setInfo] = useState<CampaignNext>();
  const [view, show] = useState<"time" | "go">();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Mission 1 has nothing to save yet. It starts right away.
  const asks = member && next > 0;
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => campaignRequest<CampaignNext>({ action: "next", id }).then(setInfo).catch(() => setFailed(true)), [id]);
  useEffect(() => { if (asks) void load(); }, [asks, load]);
  const ready = <MissionReady id={id} gameSlug={gameSlug} next={next} onAdvance={onAdvance} />;
  if (!asks || failed) return ready;
  if (!info) return <p role="status" className="text-sm">Loading your next step…</p>;
  if (!info.open || view === "go") return ready;

  const { title, one, others, planned, room } = info;
  async function enter() {
    setBusy(true);
    setError("");
    try {
      const { partyId } = await campaignRequest<{ partyId: string }>({ action: "room", id });
      router.push("/party/" + partyId);
    } catch (failure) { setError((failure as Error).message); setBusy(false); }
  }
  function keepGoing() {
    show("go");
    void campaignRequest({ action: "go", id }).catch(() => { /* Only counted, never needed to play. */ });
  }
  return <div className="pb-mission-actions pb-next">
    <h3>Your progress is saved. When do you want to play {title}?</h3>
    {planned && view !== "time" && <p className="pb-next-planned">{title} is planned for <strong><LocalTime value={planned.startsAt} mode="event" /></strong>.</p>}
    {view === "time" ? <>
      <PickTime target={{ id }} title={title} suggested={info.times} hasUsualTimes={info.hasUsualTimes} others={others}
        onPlanned={startsAt => { setInfo({ ...info, planned: { startsAt, mine: true } }); show(undefined); }} />
      <button type="button" onClick={() => show(undefined)}>Back</button>
    </> : <>
      <button type="button" className={planned || room ? undefined : "new-button primary"} onClick={() => show("time")}>
        <strong>{planned ? "Change the time" : "Pick a time"}</strong><span>Everyone gets a reminder.</span></button>
      <button type="button" className={room ? "new-button primary" : undefined} disabled={busy} onClick={() => void enter()}>
        <strong>{room ? room.here ? "Back to the party room" : "Join the party room" : "Play now with others"}</strong>
        <span>{room && !room.here && room.people.length ? room.people.join(" and ") + (room.people.length === 1 ? " is" : " are") + " waiting." : "Wait in a party room while people join."}</span></button>
      <button type="button" onClick={keepGoing}><strong>Keep going</strong>
        <span>{info.mode === "solo" ? `Play ${title} on your own.` : info.mode === "coop" ? `Ready up. Start with whoever is here.` : "Ready up. It starts when your opponent is ready too."}</span></button>
      {planned && info.canInvite && <InvitePlayers id={id} part={one} />}
    </>}
    <small role="status">{error}</small>
  </div>;
}

const WAIT_MS = 15 * 60_000;
type RoomParty = { id: string; campaign?: { id: string | null; key?: string }; gameSlug: string; createdAt: string; members: { userId: string; username: string }[] };

/** The campaign inside its party room: who it waits for, and the mission itself once people are here. */
export function CampaignRoom({ party, userId, isLeader }: { party: RoomParty; userId: string; isLeader: boolean }) {
  const id = party.campaign?.id ?? null;
  const [info, setInfo] = useState<CampaignNext>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, tick] = useState(() => Date.now());
  const [planned, setPlanned] = useState("");
  const members = party.members.map(m => m.userId).join();
  const load = useCallback(() => {
    if (id) void campaignRequest<CampaignNext>({ action: "next", id }).then(data => { setInfo(data); setError(""); }).catch(failure => setError((failure as Error).message));
  }, [id]);
  // Someone new in the room is added to the campaign, and the mission can move on.
  useEffect(load, [load, members]);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 20_000);
    return () => clearInterval(timer);
  }, []);
  const versus = ["openra", "wolfenstein-enemy-territory", "valorant"].includes(party.gameSlug);
  const role = versus ? "Opponent" : "Teammate";
  const here = party.members.filter(m => m.userId !== userId).map(m => m.username);
  const missing = info?.others.filter(name => !here.includes(name)) ?? [];
  const waited = now - Date.parse(party.createdAt) >= WAIT_MS;
  const alone = !here.length;
  const title = info?.title ?? "Mission 1";
  async function start() {
    setBusy(true);
    setError("");
    try { await campaignRequest({ action: "create", game: party.gameSlug, ...(party.campaign?.key ? { campaign: party.campaign.key } : {}) }); }
    catch (failure) { setError((failure as Error).message); }
    setBusy(false);
  }
  return <section className="pb-campaign-room pb-mission-actions" aria-label="Campaign">
    <p className="new-eyebrow">Campaign party room</p>
    <h3>{info ? info.name ? `${title}: ${info.name}` : "Campaign complete" : "Find your " + role}</h3>
    <strong role="status">{alone || missing.length ? "Waiting for " + (missing.length ? missing.join(" and ") : versus ? "an Opponent" : "a Teammate") : here.join(" and ") + (here.length === 1 ? " is" : " are") + " here"}</strong>
    {alone && !waited && <small>We hold your place for 15 minutes, even with your phone locked.</small>}
    {alone && waited && !planned && <>
      <p>Nobody has joined yet. Pick a time so you can both be here{versus ? "." : `, or play ${title} on your own.`}</p>
      <PickTime target={id ? { id } : { game: party.gameSlug, ...(party.campaign?.key ? { campaign: party.campaign.key } : {}) }} title={title} suggested={info?.times ?? []} hasUsualTimes={info?.hasUsualTimes ?? false} others={info?.others ?? []} onPlanned={setPlanned} />
    </>}
    {planned && <p className="pb-next-planned">{title} is planned for <strong><LocalTime value={planned} mode="event" /></strong>. You can leave this room.</p>}
    {!id && !alone && (isLeader ? <button type="button" className="new-button primary" disabled={busy} onClick={() => void start()}>{busy ? "Starting…" : "Start the campaign"}</button>
      : <small>The party leader starts the campaign.</small>)}
    {id && info && (!alone || waited || !info.open) && <MissionReady key={info.mission} id={id} gameSlug={party.gameSlug} next={info.mission} invites={false} onAdvance={load} />}
    <InvitePlayers part={info?.one ?? "mission"} roomId={party.id} startOpen={alone} />
    {id && <Link href={"/events/" + id}>{info?.mission ? "See the results so far" : "Open the campaign"}</Link>}
    {error && <small role="alert">{error}</small>}
  </section>;
}
