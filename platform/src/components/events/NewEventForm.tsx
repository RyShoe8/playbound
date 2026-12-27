"use client";
import {EventHostingPicker} from "@/components/events/EventHostingPicker";
import {EventGamesPicker} from "@/components/events/EventGamesPicker";
import type {EventOption} from "@/lib/events/hosting";
import { supportsAdditionalGames, type EventGame } from "@/lib/events/types";
import { includesValorant, VALORANT_TEAM_SIZE, valorantRequirement } from "@/lib/events/tournamentRules";
import { PremiumSelect } from "@/components/ui/PremiumSelect";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { EventCoverField } from "@/components/events/EventCoverField";

export function NewEventForm({
  choices,gameOptions,
  initialGameSlug = "",
  initialTeamSize = 1,
  community = false,
}: {
  initialGameSlug?: string;
  initialTeamSize?: number;
  community?: boolean;
  choices?:EventOption[];
  gameOptions: { slug: string; title: string; coverImage?: string | null }[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [eventType, setEventType] = useState("tournament");
  const [moreGames, setMoreGames] = useState<EventGame[]>([]);
  const [edition,setEdition]=useState("");const [hosting,setHosting]=useState("");
  const [gameSlug, setGameSlug] = useState(initialGameSlug);
  const [coverImage, setCoverImage] = useState<string | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [maxParticipants, setMaxParticipants] = useState("");
  const [discordInviteUrl, setDiscordInviteUrl] = useState("");
  const [tournamentFormat, setTournamentFormat] = useState("single_elim");
  const [teamSize, setTeamSize] = useState(String(initialTeamSize));
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const [message, setMessage] = useState("");

  const valorant = eventType === "tournament" && includesValorant({ gameSlug, additionalGames: moreGames });
  const effectiveTeamSize = valorant ? VALORANT_TEAM_SIZE : teamSize;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (endsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
      setState("error");
      setMessage("The end time must be after the start time.");
      return;
    }
    setState("busy");
    try {
      const timezone =
        typeof Intl !== "undefined"
          ? Intl.DateTimeFormat().resolvedOptions().timeZone
          : undefined;
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title,
          hostType: community ? "community" : "playbound",
          description: description.trim(),
          eventType,
          gameSlug: gameSlug || null, editionSlug:edition||null,...(hosting?{hostingMode:hosting}:{}),
          additionalGames: supportsAdditionalGames(eventType) ? moreGames : [],
          coverImage: coverImage || null,

          startsAt: new Date(startsAt).toISOString(),
          endsAt: endsAt ? new Date(endsAt).toISOString() : null,
          timezone,
          maxParticipants:
            eventType === "tournament"
              ? null
              : maxParticipants
                ? Number(maxParticipants)
                : null,
          discordInviteUrl: discordInviteUrl || null,
          status: "registration_open",
          ...(eventType === "tournament"
            ? {
                tournamentFormat,
                teamSize: Number(effectiveTeamSize) || 1,
                checkInRequired: true,
              }
            : {}),
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        router.push(data?.event?.id ? `/events/${data.event.id}` : "/events");
        router.refresh();
      } else {
        setState("error");
        setMessage(data?.error ?? "Something went wrong.");
      }
    } catch {
      setState("error");
      setMessage("Couldn't reach the server.");
    }
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-xl space-y-4">
      <label className="block space-y-1 text-sm">
        <span className="font-semibold">Type</span>
        <PremiumSelect
          value={eventType}
          onChange={(e) => setEventType(e.target.value)}
          className="w-full"
        >
          <option value="tournament">Tournament</option>
          <option value="campaign">Campaign</option>
          <option value="party">Scheduled party</option>
        </PremiumSelect>
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-semibold">Title</span>
        <input
          required
          minLength={3}
          maxLength={150}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. TF2 Classic Friday Night"
          className="w-full rounded-lg border border-border bg-secondary/50 px-3 py-2 text-foreground"
        />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-semibold">
          Description <span className="font-normal text-muted-foreground">(optional)</span>
        </span>
        <textarea
          rows={4}
          maxLength={4000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Match details, rules, voice chat channels, or schedule…"
          className="w-full rounded-lg border border-border bg-secondary/50 px-3 py-2 text-foreground"
        />
      </label>
      {choices?<EventHostingPicker choices={choices} game={gameSlug} edition={edition} mode={hosting} change={(g,e,m)=>{setGameSlug(g);setEdition(e);setHosting(m)}}/>:      <label className="block space-y-1 text-sm">
        <span className="font-semibold">Game</span>
        <PremiumSelect
          value={gameSlug}
          onChange={(e) => setGameSlug(e.target.value)}
          className="w-full"
        >
          <option value="">No game linked</option>
          {gameOptions.map((g) => (
            <option key={g.slug} value={g.slug}>
              {g.title}
            </option>
          ))}
        </PremiumSelect>
      </label>}

      {supportsAdditionalGames(eventType) && <EventGamesPicker choices={choices} gameOptions={gameOptions} games={moreGames} change={setMoreGames}/>}

      <EventCoverField
        game={gameOptions.find(game => game.slug === gameSlug)}
        coverImage={coverImage}
        setCoverImage={setCoverImage}
        uploadingCover={uploadingCover}
        setUploadingCover={setUploadingCover}
        setMessage={setMessage}
        community={community}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-sm">
          <span className="font-semibold">Starts</span>
          <input
            required
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            className="w-full rounded-lg border border-border bg-secondary/50 px-3 py-2 text-foreground"
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="font-semibold">{eventType === "campaign" ? "Ends" : "Ends (optional)"}</span>
          <input
            required={eventType === "campaign"}
            type="datetime-local"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
            className="w-full rounded-lg border border-border bg-secondary/50 px-3 py-2 text-foreground"
          />
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        Times are in your local timezone. Everyone else sees them in theirs.
      </p>
      {eventType !== "tournament" ? (
        <label className="block space-y-1 text-sm">
          <span className="font-semibold">Capacity (optional)</span>
          <input
            type="number"
            min={1}
            value={maxParticipants}
            onChange={(e) => setMaxParticipants(e.target.value)}
            className="w-full rounded-lg border border-border bg-secondary/50 px-3 py-2 text-foreground"
          />
        </label>
      ) : null}
      <label className="block space-y-1 text-sm">
        <span className="font-semibold">Discord invite override (optional)</span>
        <input
          value={discordInviteUrl}
          onChange={(e) => setDiscordInviteUrl(e.target.value)}
          placeholder="https://discord.gg/…"
          className="w-full rounded-lg border border-border bg-secondary/50 px-3 py-2 text-foreground"
        />
      </label>
      {eventType === "tournament" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span className="font-semibold">Format</span>
            <PremiumSelect
              value={tournamentFormat}
              onChange={(e) => setTournamentFormat(e.target.value)}
              className="w-full"
            >
              <option value="single_elim">Single elimination</option>
              <option value="double_elim">Double elimination</option>
              <option value="round_robin">Round robin</option>
              <option value="ffa">Free-for-all</option>
            </PremiumSelect>
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-semibold">Team size</span>
            <input
              type="number"
              min={1}
              max={16}
              value={effectiveTeamSize}
              readOnly={valorant}
              onChange={(e) => setTeamSize(e.target.value)}
              className="w-full rounded-lg border border-border bg-secondary/50 px-3 py-2 text-foreground"
            />
          </label>
          {valorant && <p className="text-sm text-muted-foreground sm:col-span-2">
            {valorantRequirement} All players must check in before you generate the bracket.
          </p>}
        </div>
      ) : null}
      {state === "error" || message ? (
        <p role="alert" className="text-sm text-destructive">{message}</p>
      ) : null}
      <button
        type="submit"
        disabled={state === "busy" || uploadingCover}
        className="rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground transition-all hover:brightness-110 disabled:opacity-60"
      >
        {state === "busy" ? "Publishing…" : "Publish event"}
      </button>
    </form>
  );
}
