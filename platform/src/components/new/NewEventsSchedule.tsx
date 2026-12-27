"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { inPreview } from "@/lib/preview";
import { CampaignDesk } from "@/components/events/CampaignDesk";
import { TournamentDesk } from "@/components/events/TournamentDesk";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CalendarDays, Plus } from "@/components/icons";
import type { SerializedEvent } from "@/lib/events/serialize";
import { EventLocalWhen } from "@/components/LocalTime";
import type { CampaignCatalog } from "@/lib/events/campaignShelf.server";
import { eventTypeLabel } from "@/lib/events/types";

const CommunityForm = dynamic(() => import("@/components/events/NewEventForm").then(m => m.NewEventForm), {
  loading: () => <p role="status">Opening event form…</p>,
});

export function NewEventsSchedule({ events, titles, catalog, gameOptions }: {
  gameOptions?: { slug: string; title: string; coverImage: string | null }[];
  events: SerializedEvent[];
  titles: Record<string, string>;
  catalog?: CampaignCatalog;
}) {
  const [editor, setEditor] = useState<"closed" | "hidden" | "open">("closed");
  const requested = useSearchParams().get("filter");
  const filter = requested === "tournament" || requested === "campaign" ? requested : "all";
  const campaigns = filter === "campaign";
  const tournaments = filter === "tournament";
  function setFilter(value: string) {
    if (value === filter) return;
    const url = new URL(window.location.href);
    // The campaign filters mean nothing on the other tabs.
    url.search = value === "all" ? "" : "?filter=" + value;
    window.history.pushState(null, "", url);
  }
  const preview=inPreview("party");
  const visible = events.filter(event => (event.eventType === "tournament" || event.eventType === "campaign") &&
    (filter === "all" || event.eventType === filter));
  return <>
    <header className="new-page-heading">
      <div><p className="new-eyebrow">Competition</p>
        <h1>{tournaments ? "Tournaments" : campaigns ? "Campaigns" : "Events"}</h1>
        <p>{tournaments ? "Enter a tournament or host one for your community." : campaigns
          ? "Stories you finish together, one mission at a time. Games you already have come first."
          : "Want to settle a rivalry tonight? Enter a tournament. For a longer run, bring your team back for each campaign mission and see how the story ends."}</p>
      </div>
      {tournaments && visible.length>0 && <a className="new-button" href="#tournament-schedule">View schedule ↓</a>}
      <div className="new-actions">
        {preview && <Link className="new-button" href="/multiplayer?section=schedule">Scheduled parties</Link>}
        {filter==="all" && (preview && gameOptions ?
          <button className="new-button primary" aria-expanded={editor==="open"} aria-controls="event-editor"
            onClick={() => setEditor(editor==="open" ? "hidden" : "open")}>
            {editor==="open" ? "Hide form" : <><Plus className="size-4" />{editor==="hidden" ? "Resume event" : "Create event"}</>}
          </button> :
          <Link href="/events/create" className="new-button primary"><Plus className="size-4" />Create event</Link>)}
      </div>
    </header>
    {gameOptions && <section id="event-editor" hidden={editor!=="open" || filter!=="all"}>
      {editor!=="closed" && <div className="new-panel new-pad space-y-4">
        <h2 className="text-xl font-bold">Create a community event</h2>
        <p>Publishing an event does not reserve a server. <Link className="underline" href="/events/create" target="_blank" rel="noopener">Open the event guide in a new tab</Link></p>
        <CommunityForm gameOptions={gameOptions} community />
      </div>}
    </section>}
    <section className="pb-event-index" aria-label="Event schedule">
      <div className="new-events-filters" role="group" aria-label="Filter events">
        {[["all","All events"],["tournament","Tournaments"],["campaign","Campaigns"]].map(([value,label]) =>
          <button key={value} type="button" data-event-filter={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>
        )}
      </div>
      {tournaments ? <TournamentDesk/> : <CampaignDesk key={filter} showControls={preview} compact={!campaigns} catalog={catalog} />}
      {tournaments && <h2 id="tournament-schedule" className="pb-tourney-schedule">Tournament schedule</h2>}
      {(!campaigns || visible.length > 0) && <div className="new-panel new-event-schedule" aria-live="polite">
        {visible.length ? visible.map(event => <Link className="new-event-row" href={`/events/${event.id}`} key={event.id}>
          <div className="new-event-time"><EventLocalWhen startsAt={event.startsAt} endsAt={event.endsAt} /></div>
          {event.coverImage ? <img src={event.coverImage} alt={`${event.title} event artwork`} className="new-event-thumb" loading="lazy" /> : <div className="new-event-thumb new-event-placeholder" aria-hidden="true"><CalendarDays size={34} /></div>}
          <div className="new-event-summary">
            <p className="new-eyebrow">{event.status === "live" ? "● Live now · " : ""}{eventTypeLabel(String(event.eventType))}{event.featured ? " · Featured" : ""}</p>
            <h2>{event.title}</h2>
            <p>{event.gameSlug ? titles[event.gameSlug] || event.gameSlug : "PlayBound community"}</p>
            {event.description && <p className="new-event-description">{event.description}</p>}
          </div>
          <div className="new-event-attendance"><span>{event.counts?.going ?? 0} going{event.maxParticipants ? ` / ${event.maxParticipants}` : ""}</span><strong>{tournaments ? "View tournament →" : "View event →"}</strong></div>
        </Link>) : <div className="new-pad"><h2>{tournaments ? "No tournaments scheduled yet" : "No events scheduled yet"}</h2>
          <p>{tournaments ? "Create a tournament to get the first bracket started." : "Create an event or explore the campaigns above."}</p></div>}
      </div>}
    </section>
  </>;
}
