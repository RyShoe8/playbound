"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { OwnedStoreImportButton } from "./OwnedStoreLibraryPanel";
import { SectionHeader } from "@/components/ui/bits";
import { useDiscordStore } from "@/stores/discordStore";
import { CheckCircle2 } from "@/components/icons";
import { Checkbox } from "@/components/ui/Checkbox";
import { SITE_DISCORD_INVITE } from "@/lib/site";

export function ConnectedAccounts({
  googleConnected,
  discordConfigured,
}: {
  googleConnected: boolean;
  discordConfigured: boolean;
}) {
  const { discordLinked, discordProfile, loading, refresh, unlink } = useDiscordStore();

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <section>
      <SectionHeader title="Connected Accounts" />
      <div className="space-y-4">
        <OwnedStoreImportButton />
        {/* Google Account */}
        <div className="flex items-center justify-between rounded-xl border border-border bg-card p-4">
          <div>
            <h3 className="text-sm font-bold">Google</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {googleConnected
                ? "Your PlayBound account is linked to Google."
                : "Not connected to Google."}
            </p>
          </div>
          {googleConnected && (
            <span className="flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
              <CheckCircle2 className="size-3.5" /> Connected
            </span>
          )}
        </div>

        {/* Discord Account */}
        <div className="flex items-center justify-between rounded-xl border border-border bg-card p-4">
          <div>
            <h3 className="text-sm font-bold">Discord</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Linking Discord allows you to easily find your friends.
            </p>
            {loading ? (
              <p className="mt-2 text-xs text-muted-foreground animate-pulse">Loading...</p>
            ) : discordLinked && discordProfile ? (
              <div className="mt-2 flex items-center gap-2">
                {discordProfile.avatar && (
                  <img
                    src={discordProfile.avatar}
                    alt={`${discordProfile.username}'s Discord avatar`}
                    className="size-6 rounded-full"
                  />
                )}
                <span className="text-sm font-semibold text-[#5865F2]">
                  {discordProfile.globalName ? `${discordProfile.globalName} (${discordProfile.username})` : discordProfile.username}
                </span>
                <span className="text-xs text-muted-foreground">
                  Linked {new Date(discordProfile.linkedAt).toLocaleDateString()}
                </span>
              </div>
            ) : (
              !discordConfigured && (
                <p className="mt-2 text-xs text-destructive">
                  Discord linking is not configured on this deployment.
                </p>
              )
            )}
          </div>
          <div>
            {loading ? null : discordLinked ? (
              <div className="flex items-center gap-4">
                <span className="flex items-center gap-1 rounded-full bg-[#5865F2]/10 px-3 py-1 text-xs font-bold text-[#5865F2]">
                  <CheckCircle2 className="size-3.5" /> Connected
                </span>
                <button
                  type="button"
                  onClick={() => unlink()}
                  className="rounded-full border border-border bg-secondary px-4 py-2 text-xs font-bold hover:bg-secondary/70 disabled:opacity-50"
                >
                  Disconnect
                </button>
              </div>
            ) : discordConfigured ? (
              <Link
                href="/api/auth/discord/start"
                className="inline-flex rounded-full bg-[#5865F2] px-4 py-2 text-xs font-bold text-white hover:brightness-110"
              >
                Connect Discord
              </Link>
            ) : null}
          </div>
        </div>
        {discordLinked && discordProfile ? <DiscordPings /> : null}
      </div>
    </section>
  );
}

/** Discord messages reach a phone, which the site can’t do yet. Off until turned on. */
function DiscordPings() {
  const { discordProfile, setPings } = useDiscordStore();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ error: string; joinServer?: boolean } | null>(null);
  const blocked = discordProfile?.pingsBlocked
    ? { error: "Discord stopped letting us message you. Join the PlayBound Discord, then turn this off and on again.", joinServer: true }
    : null;
  const shown = problem || blocked;

  async function change(on: boolean) {
    setBusy(true);
    setProblem(await setPings(on));
    setBusy(false);
  }

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <Checkbox
        checked={Boolean(discordProfile?.pings)}
        disabled={busy}
        onCheckedChange={(on) => void change(on)}
        label="Message me on Discord"
        description="When a teammate or opponent arrives, someone invites you to play, your event is about to start, or a server you rent goes down."
      />
      {shown ? (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {shown.error}{" "}
          {shown.joinServer ? <a href={SITE_DISCORD_INVITE} target="_blank" rel="noopener noreferrer" className="font-semibold underline">Join the PlayBound Discord</a> : null}
        </p>
      ) : null}
    </div>
  );
}
