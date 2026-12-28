import { preparationFor } from "@/lib/events/partyPreparation";
import { SendToPC } from "@/components/launch/SendToPC";
import {eventUsesPartyVoice} from "@/lib/playTogether/mediaConfig";
import { Suspense } from "react";
import { competitionView } from "@/lib/events/competition";
import { currentCampaign } from "@/lib/events/campaignStore";
import { campaignArtwork } from "@/lib/events/campaignTemplates";
import { campaignSummary } from "@/lib/events/campaign";
import { JoinCampaign } from "@/components/events/CampaignInvite";
import { campaignOffer } from "@/lib/events/campaignJoin.server";
import { CampaignProgress } from "@/components/events/CampaignProgress";
import { canOpenScheduled } from "@/lib/events/scheduled";
import { inPreview } from "@/lib/preview";
import Party from "@/lib/models/Party";
import { ScheduledPartyAction } from "@/components/events/ScheduledPartyAction";
import Link from "next/link";
import { ShareButtons } from "@/components/ShareButtons";
import { SITE_URL } from "@/lib/site";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { Types } from "mongoose";
import { CalendarDays, Users } from "@/components/icons";
import dbConnect from "@/lib/db";
import PlatformEvent from "@/lib/models/PlatformEvent";
import EventRsvp from "@/lib/models/EventRsvp";
import User from "@/lib/models/User";
import { getGame } from "@/lib/catalog";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { getRsvpCounts } from "@/lib/events/rsvpCounts";
import { serializeEvent } from "@/lib/events/serialize";
import { getEventPresenceAggregates } from "@/lib/events/presenceAgg";
import { EVENT_TYPES, canRsvp } from "@/lib/events/types";
import { pageMetadata } from "@/lib/seo";
import { absoluteUrl } from "@/lib/site";
import { JsonLd, graph, breadcrumbSchema, ORGANIZATION_ID } from "@/components/JsonLd";
import { EventRsvpActions } from "@/components/events/EventRsvpActions";
import { EventFriendsAttending } from "@/components/events/EventFriendsAttending";
import { EventActionBar } from "@/components/events/EventActionBar";
import { joinableServerForEvent } from "@/lib/communityHosting/discovery";
import { EventManageActions } from "@/components/events/EventManageActions";
import { EventViewTracker } from "@/components/events/EventViewTracker";
import { MatchBoard } from "@/components/events/MatchBoard";
import { TournamentBracket } from "@/components/events/TournamentBracket";
import { TournamentCheckInButton } from "@/components/events/TournamentCheckInButton";
import { EventRoster } from "@/components/events/EventRoster";
import { EventLocalWhen } from "@/components/LocalTime";
import { includesValorant, valorantRequirement } from "@/lib/events/tournamentRules";
import { teamSizeLabel } from "@/lib/events/types";
import {
  Tournament,
  TournamentMatch,
  TournamentParticipant,
  TournamentTeam,
} from "@/lib/models/Tournament";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ join?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  if (!Types.ObjectId.isValid(id)) return { title: "Event" };
  await dbConnect();
  const event = await PlatformEvent.findOne({ _id: id, eventType: { $in: EVENT_TYPES } })
    .select({ title: 1, description: 1, startsAt: 1, visibility: 1, gameSlug: 1 })
    .lean();

  const when = event?.startsAt
    ? new Date(event.startsAt).toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
      })
    : null;

  return pageMetadata({
    title: event?.title || "Event",
    description:
      event?.description?.trim() ||
      `A PlayBound community event${when ? ` on ${when}` : ""}. See who is going and RSVP.`,
    path: `/events/${id}`,
    /*
     * Event pages are never indexed, public or not. Events are time-limited, so
     * a page is stale within days and would linger in results as an expired
     * URL; the /events listing is the page that should rank. They stay
     * followable and shareable, and are left out of the sitemap.
     */
    noIndex: true,
  });
}

export default function EventDetailPage(props:Props) {
  return <Suspense fallback={
    <div role="status" data-page-loading="" className="mx-auto max-w-5xl space-y-4 px-4 py-6">
      <span className="sr-only">Opening event…</span>
      <div className="h-40 rounded-xl bg-muted motion-safe:animate-pulse"/>
      <div className="h-8 max-w-sm rounded bg-muted motion-safe:animate-pulse"/>
      <div className="h-24 rounded-xl bg-muted/60"/>
    </div>
  }><EventDetails {...props}/></Suspense>;
}

async function EventDetails({ params, searchParams }: Props) {
  // Per-request by nature: live data, the signed-in viewer, or both.
  // Reads the database before it reads anything request-scoped, which
  // Cache Components will not allow during a prerender.
  await connection();
  const { id } = await params;
  if (!Types.ObjectId.isValid(id)) notFound();

  await dbConnect();
  const eventDoc = await PlatformEvent.findOne({ _id: id, eventType: { $in: EVENT_TYPES } }).lean();
  if (!eventDoc) notFound();

  const [counts, presence, game, session, hostedServer] = await Promise.all([
    getRsvpCounts(eventDoc._id),
    getEventPresenceAggregates({
      eventId: eventDoc._id,
      gameSlug: eventDoc.gameSlug,
    }),
    eventDoc.gameSlug ? getGame(eventDoc.gameSlug) : Promise.resolve(null),
    getServerSession(authOptions),
    joinableServerForEvent(id),
  ]);

  const event = serializeEvent(eventDoc, counts, game?.coverImage || null);
  const canOpenParty = session?.user && (inPreview("party") || event.eventType==="party") && canOpenScheduled(event,inPreview("party"));
  const eventParty = canOpenParty
    ? await Party.findOne({ eventId:event.id, tournamentMatchId:null, status: { $ne: "ended" } }).select("_id").lean()
    : null;
  let myRsvp: string | null = null;
  if (session?.user?.id) {
    const r = await EventRsvp.findOne({
      eventId: eventDoc._id,
      userId: session.user.id,
    }).lean();
    myRsvp = r?.status || null;
  }

  // A planned mission lives on its campaign's page, with the party room and the time.
  if (eventDoc.campaign?.id && session?.user?.id && (await currentCampaign(eventDoc.campaign.id))?.players.some(p => p.id === session.user.id))
    redirect("/events/" + eventDoc.campaign.id);

  const preparation = await preparationFor(eventDoc, session?.user?.id, myRsvp==="going",game).catch(()=>null);
  let organizerName: string | null = null;
  const orgId = eventDoc.organizerId || eventDoc.createdBy;
  if (orgId) {
    const u = await User.findById(orgId).select({ username: 1 }).lean();
    organizerName = u?.username || null;
  }

  const goingRsvps = await EventRsvp.find({
    eventId: eventDoc._id,
    status: "going",
  })
    .select({ userId: 1 })
    .lean();
  const goingIds = goingRsvps.map((r) => r.userId);
  const goingUsers = goingIds.length
    ? await User.find({ _id: { $in: goingIds } }).select({ username: 1 }).lean()
    : [];
  const nameById = new Map(
    goingUsers.map((u) => [String(u._id), u.username || "Player"])
  );
  const registeredPeople = goingRsvps.map((r) => ({
    userId: String(r.userId),
    username: nameById.get(String(r.userId)) || "Player",
  }));

  let board:Awaited<ReturnType<typeof competitionView>>|null=null;
  let tournamentPayload: {
    format: string;
    teamSize: number;
    teams: {
      id: string;
      name: string;
      captainUserId: string;
      members: { userId: string; username: string }[];
    }[];
    participants: {
      id: string;
      userId: string | null;
      teamId: string | null;
      label: string;
      state: string;
      seed: number | null;
    }[];
    matches: {
      id: string;
      round: number;
      matchNumber: number;
      participantAId: string | null;
      participantBId: string | null;
      status: string;
      winnerParticipantId: string | null;
      scoreA: number | null;
      scoreB: number | null;
    }[];
  } | null = null;

  if (event.eventType === "tournament") {
    const t = await Tournament.findOne({ eventId: eventDoc._id }).lean();
    if (t) {
      const [participants, matches, teams] = await Promise.all([
        TournamentParticipant.find({ tournamentId: t._id }).lean(),
        TournamentMatch.find({ tournamentId: t._id })
          .sort({ round: 1, matchNumber: 1 })
          .lean(),
        TournamentTeam.find({ tournamentId: t._id }).lean(),
      ]);
      if(inPreview("party"))board=await competitionView(eventDoc,t,participants,matches,session?.user?.id,session?.user?.role==="admin");
      const teamMap = new Map(teams.map((tm) => [String(tm._id), tm]));
      tournamentPayload = {
        format: t.format,
        teamSize: t.teamSize || 1,
        teams: teams.map((tm) => ({
          id: String(tm._id),
          name: tm.name,
          captainUserId: String(tm.captainUserId),
          members: (tm.memberUserIds || []).map((id: unknown) => ({
            userId: String(id),
            username: nameById.get(String(id)) || "Player",
          })),
        })),
        participants: participants.map((p) => ({
          id: String(p._id),
          userId: p.userId ? String(p.userId) : null,
          teamId: p.teamId ? String(p.teamId) : null,
          label: p.label || (p.userId ? nameById.get(String(p.userId)) : null) || (p.teamId ? teamMap.get(String(p.teamId))?.name : null) || "Participant",
          state: p.state,
          seed: p.seed,
        })),
        matches: matches.map((m) => ({
          id: String(m._id),
          round: m.round,
          matchNumber: m.matchNumber,
          participantAId: m.participantAId ? String(m.participantAId) : null,
          participantBId: m.participantBId ? String(m.participantBId) : null,
          status: m.status,
          winnerParticipantId: m.winnerParticipantId
            ? String(m.winnerParticipantId)
            : null,
          scoreA: m.scoreA,
          scoreB: m.scoreB,
        })),
      };
    }
  }

  const isAdmin = session?.user?.role === "admin";

  const campaign = inPreview("party") && event.eventType === "campaign" &&
    (event.visibility === "public" || myRsvp || isAdmin || String(orgId)===session?.user?.id)
    ? await currentCampaign(event.id) : null;
  const {join}=await searchParams;
  const member=campaign?.players.some(p=>p.id===session?.user?.id);
  const code=!member && event.eventType==="campaign" && typeof join==="string" && /^[0-9a-f]{24}$/.test(join) ? join : null;
  const offer=code ? await campaignOffer(event.id,code) : null;
  const progress=campaign ? campaignSummary(campaign,session?.user?.id) : null;
  const isLive = event.status === "live";
  const rosterLocked=Boolean(board?.rounds.length || campaign);
  const rsvpOpen = !rosterLocked && canRsvp(event.status);

  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-6 sm:px-6 lg:px-8">
      {/*
        Event markup, so a listing can carry its date in the result rather than
        looking like any other page. Only for public events — an unlisted one is
        noindexed above, and describing it here would work against that.
      */}
      {event.visibility !== "unlisted" && (
        <JsonLd
          data={graph(
            {
              "@type": "Event",
              "@id": absoluteUrl(`/events/${event.id}`) + "#event",
              name: event.title,
              url: absoluteUrl(`/events/${event.id}`),
              startDate: event.startsAt,
              endDate: event.endsAt,
              ...(event.description ? { description: event.description } : {}),
              /*
               * Online, always. PlayBound events happen in a game, so the
               * "location" is the game itself rather than a place — Google
               * treats a missing location as an error on an Event.
               */
              eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
              eventStatus:
                event.status === "cancelled"
                  ? "https://schema.org/EventCancelled"
                  : "https://schema.org/EventScheduled",
              location: {
                "@type": "VirtualLocation",
                url: absoluteUrl(
                  event.gameSlug ? `/games/${event.gameSlug}` : `/events/${event.id}`
                ),
              },
              organizer: { "@id": ORGANIZATION_ID },
              isAccessibleForFree: true,
            },
            breadcrumbSchema([
              { name: "Events", path: "/events" },
              { name: event.title, path: `/events/${event.id}` },
            ])
          )}
        />
      )}
      <EventViewTracker
        eventId={event.id}
        eventType={String(event.eventType)}
        gameSlug={event.gameSlug}
      />

      {code && <JoinCampaign id={event.id} code={code} offer={offer} signedIn={!!session?.user}/>}
      {campaign && progress ? <CampaignProgress initial={progress} eventId={event.id}
        art={campaignArtwork(progress.template,game?.screenshots,game?.coverImage)}
        description={event.description} gameName={game?.title||campaign.gameSlug} gameSlug={campaign.gameSlug}
        sample={campaign.source==="local-demo"} organizer={event.status!=="cancelled" && campaign.organizerId===session?.user?.id && String(orgId)===session?.user?.id}/>
        : <>
      {event.coverImage ? (
        <div className="relative h-48 sm:h-64 w-full overflow-hidden rounded-2xl border border-border/80 bg-card/60 shadow-lg shadow-black/20">
          <img
            src={event.coverImage}
            alt={`${event.title} event cover image`}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-background via-background/40 to-transparent" />
        </div>
      ) : null}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
          {isLive ? (
            <span className="rounded-md bg-red-500/15 px-2 py-0.5 text-red-400">Live now</span>
          ) : null}
          <span>
            {event.eventType === "tournament"
              ? "Tournament"
              : event.eventType === "party"
                ? "Party"
                : "Scheduled party"}
          </span>
          {event.hostType === "playbound" ? (
            <span className="rounded-md bg-primary/15 px-2 py-0.5 text-primary">
              PlayBound hosted
            </span>
          ) : null}
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
          {event.title}
        </h1>
        {game ? (
          <p className="text-lg font-semibold">
            <Link href={preparation?.target.editionSlug ? `/games/${game.slug}/editions/${preparation.target.editionSlug}` : `/games/${game.slug}`} className="text-primary hover:underline">
              {preparation?.title || game.title}
            </Link>
            {event.editionSlug && !preparation ? (
              <span className="text-muted-foreground"> · {event.editionSlug}</span>
            ) : null}
          </p>
        ) : null}
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <CalendarDays className="size-4" />
          <EventLocalWhen startsAt={event.startsAt} endsAt={event.endsAt} />
        </p>
        {tournamentPayload ? (
          <p className="text-sm font-semibold text-muted-foreground">
            {teamSizeLabel(tournamentPayload.teamSize)}
          </p>
        ) : null}
      </div>

      </>}
      <div className="flex flex-wrap gap-4 text-sm font-semibold">
        <span className="inline-flex items-center gap-1.5">
          <Users className="size-4" /> {counts.going} going
          {event.maxParticipants ? ` / ${event.maxParticipants}` : ""}
        </span>
        <span className="text-emerald-400">{presence.online} online</span>
        <span className="text-violet-400">{presence.playing} playing</span>
        {counts.maybe > 0 ? (
          <span className="text-muted-foreground">{counts.maybe} maybe</span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        {preparation && !rosterLocked && <SendToPC {...preparation} install={false} />}
        {canOpenParty && !rosterLocked && <ScheduledPartyAction editionSlug={eventDoc.editionSlug} eventId={event.id} gameSlug={event.gameSlug} organizer={String(orgId) === session?.user?.id} roomId={eventParty ? String(eventParty._id) : null} />}
        <EventActionBar
          partyVoice={eventUsesPartyVoice(event.eventType)}
          offlineDemo={process.env.PLAYBOUND_LOCAL_PREVIEW==="1"}
          hostedServer={hostedServer}
          eventId={event.id}
          gameSlug={event.gameSlug}
          discordInviteUrl={event.discordInviteUrl}
          startsAt={event.startsAt}
          endsAt={event.endsAt}
          discordRoomReady={Boolean(
            eventDoc.discordVoiceChannelId && !eventDoc.discordVoiceCleanedAt
          )}
          isLive={isLive}
          game={game}
        />
        {(isAdmin || (session?.user?.id && orgId && String(orgId) === session.user.id)) ? (
          <EventManageActions
            eventId={event.id}
            isCancelled={event.status === "cancelled"}
          />
        ) : null}
      </div>

      {board && <MatchBoard eventId={event.id} data={board}/>}
      <section className="space-y-3">
        {rosterLocked ? <p className="text-sm text-muted-foreground">
          {campaign ? "Teams are set for this campaign." : "Registration closed when the bracket was set."}
        </p> : <>
        <h2 className="text-sm font-bold tracking-wide text-muted-foreground uppercase">
          {event.eventType === "tournament" ? "Register" : "Join the fun"}
        </h2>
        <EventRsvpActions
          eventId={event.id}
          gameSlug={event.gameSlug}
          initialStatus={myRsvp}
          disabled={!rsvpOpen}
          mode={event.eventType === "tournament" ? "register" : "rsvp"}
        />
        </>}
        {/* Events fill through friends: the share sits right where people commit. */}
        <ShareButtons
          variant="row"
          className="pt-1"
          url={`${SITE_URL}/events/${event.id}`}
          title={event.title}
          text={game?.title ? `A ${game.title} event on PlayBound` : "A PlayBound community event"}
          kind="event"
          slug={event.id}
        />
      </section>

      <EventRoster
        eventId={event.id}
        eventType={event.eventType}
        people={registeredPeople}
        teams={tournamentPayload?.teams || []}
        teamSize={tournamentPayload?.teamSize || 1}
        isAdmin={isAdmin && !rosterLocked}
        locked={rosterLocked}
        registered={!rosterLocked && myRsvp === "going"}
      />

      {!campaign && event.description.trim() ? (
        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-sm font-bold tracking-wide text-muted-foreground uppercase">
            About
          </h2>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
            {event.description}
          </p>
        </section>
      ) : null}

      <EventFriendsAttending eventId={event.id} />

      {!board && tournamentPayload ? (
        <>
          <TournamentCheckInButton eventId={event.id} />
          <TournamentBracket
            eventId={event.id}
            format={tournamentPayload.format}
            requirement={includesValorant(event) ? valorantRequirement : undefined}
            teamSize={tournamentPayload.teamSize}
            participants={tournamentPayload.participants}
            matches={tournamentPayload.matches}
            isAdmin={isAdmin}
          />
        </>
      ) : null}

      {(event.recommendedModSlugs?.length || event.modSlugs?.length) ? (
        <section className="rounded-xl border border-border bg-card p-4">
          <h2 className="text-sm font-bold tracking-wide text-muted-foreground uppercase">
            Mods
          </h2>
          <ul className="mt-2 space-y-1 text-sm">
            {[...(event.modSlugs || []), ...(event.recommendedModSlugs || [])]
              .filter((v, i, a) => a.indexOf(v) === i)
              .map((slug) => (
                <li key={slug}>
                  <Link href={`/mods/${slug}`} className="text-primary hover:underline">
                    {slug}
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ) : null}

      {organizerName ? (
        <p className="text-xs text-muted-foreground">
          Organized by{" "}
          <Link
            href={`/users/${encodeURIComponent(organizerName)}`}
            className="font-semibold text-foreground hover:underline"
          >
            {organizerName}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
