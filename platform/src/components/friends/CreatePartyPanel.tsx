"use client";

import {MultiPassBadge} from "@/components/MultiPassBadge";
import { useRef, useState } from "react";
import { usePartyStore } from "@/stores/partyStore";
import { useFriendsStore } from "@/stores/friendsStore";
import {
  PARTY_NAME_MAX,
  PARTY_VISIBILITY_LABELS,
  type PartyVisibility,
} from "@/lib/playTogether/types";
import { telemetry } from "@/lib/telemetry";
import { getPartyHostableGame } from "@/lib/gameHost/catalog";
import { defaultHostMode, hostModeOptions, canUsePublicServer, type PartyHostMode } from "@/lib/multiplayer/hostModes";
import { PremiumSelect } from "@/components/ui/PremiumSelect";
import { Checkbox } from "@/components/ui/Checkbox";
import { requiredPartyEditionSlug } from "@/lib/playTogether/partyEdition";

const VISIBILITY_OPTIONS: { value: Exclude<PartyVisibility, "event">; hint: string }[] = [
  { value: "public", hint: "Anyone signed in can join. Listed on Events, and in the PlayBound Discord without names." },
  { value: "friends", hint: "Only your friends can join." },
  { value: "password", hint: "Anyone with the password can join. Not listed publicly." },
  { value: "invite_only", hint: "People you invite can join." },
];

export function CreatePartyPanel({
  gameSlug,
  editionSlug,
  initialName,
  initialFriends = [],
  playerLimit = 8,
  importedSlug,
  onCreated,
}: {
  gameSlug?: string;
  editionSlug?: string;
  initialName?: string;
  initialFriends?: string[];
  playerLimit?: number;
  importedSlug?: string;
  onCreated?: (id: string) => void;
}) {
  const { createParty, inviteFriends, provisionDiscord, error: storeError } = usePartyStore();
  const { friends } = useFriendsStore();
  const [busy, setBusy] = useState(false);
  const [voicePhase, setVoicePhase] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const creatingRef = useRef(false);

  const [visibility, setVisibility] = useState<PartyVisibility>("friends");
  const [name, setName] = useState(initialName?.slice(0, 60) || "");
  const [password, setPassword] = useState("");
  const [wantVoice, setWantVoice] = useState(true);
  const [selectedFriends, setSelectedFriends] = useState<Set<string>>(() => new Set(initialFriends));
  const partyEditionSlug = gameSlug === "stalker-anomaly" ? requiredPartyEditionSlug(gameSlug) : editionSlug || requiredPartyEditionSlug(gameSlug);

  /*
   * Only offered when the game genuinely supports more than one; a picker with
   * a single choice is noise, and the server applies the same default anyway.
   */
  const modeOptions = gameSlug ? hostModeOptions(gameSlug, partyEditionSlug) : [];
  const showHostModes = modeOptions.length > 1;
  const [hostMode, setHostMode] = useState<PartyHostMode | null>(
    gameSlug ? defaultHostMode(gameSlug, partyEditionSlug) : null
  );

  async function handleCreate() {
    if (creatingRef.current) return;
    if (selectedFriends.size >= playerLimit) {
      setError(`This party fits ${playerLimit} players including you.`);
      return;
    }
    if ([...selectedFriends].some(id => !friends.some(f=>f.id===id))) {
      setSelectedFriends(new Set(friends.filter(f=>selectedFriends.has(f.id)).map(f=>f.id)));
      setError("Your friends list changed. Review the remaining invitations.");
      return;
    }
    if (visibility === "password" && password.trim().length < 4) {
      setError("Password must be at least 4 characters.");
      return;
    }
    creatingRef.current = true;
    setBusy(true);
    setVoicePhase(false);
    setError(null);
    let closed = false;
    try {
      telemetry.track("party_create_clicked", {
        gameSlug: gameSlug || "",
        editionSlug: partyEditionSlug || "",
        visibility,
        wantVoice,
        hostMode: hostMode || "",
      });
      const party = await createParty({
        importedSlug,
        name: name.trim() || null,
        gameSlug: gameSlug || null,
        editionSlug: partyEditionSlug || null,
        visibility,
        maxSize: 8,
        password: visibility === "password" ? password.trim() : null,
        wantVoice,
        hostMode,
      });

      if (party?.id) {
        if (wantVoice) setVoicePhase(true);
        onCreated?.(party.id);
        closed = true;
        if (selectedFriends.size > 0) {
          await inviteFriends(party.id, [...selectedFriends]);
        }
        if (wantVoice) {
          await provisionDiscord(party.id);
        }
      } else {
        const recovered = usePartyStore.getState().activeParty;
        if (recovered?.id) {
          onCreated?.(recovered.id);
          closed = true;
        } else {
          setError(
            storeError ||
              "Failed to create party. Try refreshing Friends — your party may already exist."
          );
        }
      }
    } finally {
      creatingRef.current = false;
      if (!closed) {
        setBusy(false);
        setVoicePhase(false);
      }
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-4">
      <div>
        <h4 className="font-bold">Create a Party</h4>
        <p className="text-sm text-muted-foreground">
          {gameSlug && canUsePublicServer(gameSlug)
            ? "Join a public dedicated server from the live list once the party is up, or host on your PC or a PlayBound server instead."
            : gameSlug && getPartyHostableGame(gameSlug, editionSlug)
              ? "PlayBound will start a public server for this game so friends can join without port forwarding."
              : "Host a lobby, invite friends, then pick a game in the party window."}
        </p>
      </div>

      <div className="space-y-2">
        <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          Party name <span className="font-normal normal-case">(optional)</span>
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={PARTY_NAME_MAX}
          placeholder="Friday raid, OpenRA night…"
          className="h-10 w-full rounded-lg border border-border bg-secondary/50 px-3 text-sm shadow-sm backdrop-blur"
          autoComplete="off"
        />
      </div>

      <div className="space-y-2">
        <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          Who can join
        </label>
        <PremiumSelect
          value={visibility}
          onChange={(e) => setVisibility(e.target.value as PartyVisibility)}
        >
          {VISIBILITY_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {PARTY_VISIBILITY_LABELS[opt.value]}
            </option>
          ))}
        </PremiumSelect>
        <p className="text-xs text-muted-foreground">
          {VISIBILITY_OPTIONS.find((o) => o.value === visibility)?.hint}
        </p>
      </div>

      {showHostModes ? (
        <div className="space-y-2">
          <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            Where the game runs
          </label>
          <PremiumSelect
            value={hostMode ?? "native"}
            onChange={(e) => setHostMode(e.target.value === "native" ? null : e.target.value as PartyHostMode)}
          >
            {modeOptions.map((opt) => (
              <option key={opt.mode} value={opt.mode}>
                {opt.label}
              </option>
            ))}
          </PremiumSelect>
          <p className="text-xs text-muted-foreground">
            {modeOptions.find((o) => o.mode === (hostMode ?? "native"))?.hint}
          </p>
        </div>
      ) : null}

      {visibility === "password" ? (
        <div className="space-y-2">
          <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            Party password
          </label>
          <input
            type="text"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 4 characters"
            className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm"
            autoComplete="off"
          />
        </div>
      ) : null}

      <div className="flex items-start justify-between gap-3 rounded-lg border border-border px-3 py-2">
        <div className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">Voice channel</span>
          <span className="block text-xs text-muted-foreground leading-snug">
            Open a Discord voice room for this party
          </span>
        </div>
        <div className="pt-0.5">
          <Checkbox
            checked={wantVoice}
            onCheckedChange={setWantVoice}
          />
        </div>
      </div>

      <div className="space-y-2">
        <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          Invite Friends (Optional)
        </label>
        {friends.length === 0 ? (
          <p className="text-sm text-muted-foreground">Add friends to invite them.</p>
        ) : (
          <ul className="max-h-40 space-y-1 overflow-y-auto rounded-md border border-border p-2">
            {friends.map((f) => (
              <li key={f.id}>
                <div className="flex items-center rounded-md px-2 py-1 hover:bg-secondary/60 transition-colors">
                  <Checkbox
                    checked={selectedFriends.has(f.id)}
                    onCheckedChange={(checked) => {
                      const next = new Set(selectedFriends);
                      if (checked) next.add(f.id);
                      else next.delete(f.id);
                      setSelectedFriends(next);
                    }}
                    label={<span className="text-sm font-medium">{f.username}<MultiPassBadge name={f.username}/></span>}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <button
        type="button"
        disabled={busy}
        onClick={() => void handleCreate()}
        className="w-full rounded-md bg-primary px-4 py-2 font-bold text-primary-foreground disabled:opacity-50"
      >
        {busy ? (voicePhase ? "Starting voice…" : "Creating…") : "Create Party"}
      </button>
    </div>
  );
}
