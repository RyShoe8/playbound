"use client";

import { useLauncherOs } from "@/hooks/useLauncherOs";

import { useEffect, useState } from "react";
import { useDevice } from "@/hooks/useDevice";
import { useSession } from "next-auth/react";
import { clientDeviceType } from "@/lib/compatibility/clientDevice";
import { shouldOfferLauncher } from "@/lib/mobilePlay";
import { launcherInstallUrl, launcherJoinUrl, launcherPlayUrl } from "@/lib/launcher";
import { SendToPC } from "./SendToPC";
import { inPreview } from "@/lib/preview";
import Link from "next/link";
import {
  Download,
  ArrowLeft,
  Copy,
  Gamepad2,
  MonitorPlay,
  RotateCw,
  Server,
  Sparkles,
} from "@/components/icons";
import {
  launcherDownloadUrlForOs,
  launcherOsLabel,
} from "@/lib/launcherDownload";
import { firePlayboundDeepLink } from "@/lib/openPlayboundDeepLink";
import { Badge } from "@/components/ui/bits";

interface Props {
  gameSlug: string;
  gameTitle: string;
  coverImage?: string | null;
  host?: string | null;
  port?: number | null;
  serverName?: string | null;
  editionSlug?: string | null;
  editionName?: string | null;
  eventId?: string | null;
  action?: "join" | "install" | "play";
}

export function LaunchGatewayClient({
  gameSlug,
  gameTitle,
  coverImage,
  host,
  port,
  serverName,
  editionSlug,
  editionName,
  eventId,
  action = "join",
}: Props) {
  const desktop = useDevice().isDesktop;
  const [notice, setNotice] = useState("");
  const address = host && port ? (host.includes(":") ? "["+host+"]" : host)+":"+port : null;
  async function copyAddress() {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setNotice("Address copied");
    } catch {
      setNotice("Select the address to copy it.");
    }
  }
  const { status } = useSession();
  const os = useLauncherOs();
  const canSend = status === "authenticated" && inPreview("navigation");
  const deepLink = host && port
    ? launcherJoinUrl(gameSlug, host, port, serverName ?? undefined, null, editionSlug)
    : action === "install" ? launcherInstallUrl(gameSlug, editionSlug)
    : action === "play" ? launcherPlayUrl(gameSlug, editionSlug) : null;

  const webGameUrl = editionSlug
    ? `/games/${gameSlug}/editions/${editionSlug}`
    : `/games/${gameSlug}`;
  const webEventUrl = eventId ? `/events/${eventId}` : webGameUrl;

  useEffect(() => {
    const local = shouldOfferLauncher(clientDeviceType(navigator.userAgent, navigator.maxTouchPoints));
    if (!local || !deepLink) return;
    // Only the surviving effect dispatches. No elapsed time or lost focus
    // can confirm that an application actually started.
    const timer = setTimeout(() => firePlayboundDeepLink(deepLink), 0);
    return () => clearTimeout(timer);
  }, [deepLink]);

  const downloadUrl = launcherDownloadUrlForOs(os);
  const osLabel = launcherOsLabel(os);

  return (
    <div className="relative mx-auto max-w-2xl overflow-hidden rounded-3xl border border-border/80 bg-card/80 p-6 shadow-2xl backdrop-blur-xl sm:p-10">
      {/* Background ambient glow */}
      <div className="pointer-events-none absolute -top-32 -left-32 h-72 w-72 rounded-full bg-primary/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -right-32 h-72 w-72 rounded-full bg-violet-600/20 blur-3xl" />

      <div className="relative z-10 space-y-8 text-center">
        {/* Game Art & Header */}
        <div className="flex flex-col items-center gap-4">
          {coverImage ? (
            <div className="relative h-28 w-48 overflow-hidden rounded-2xl border border-border/80 shadow-lg shadow-black/40">
              <img
                src={coverImage.startsWith("http") ? coverImage : `https://playbound.club${coverImage}`}
                alt={`${gameTitle} cover art`}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
            </div>
          ) : (
            <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-primary/20 text-primary">
              <Gamepad2 className="size-10" />
            </div>
          )}

          <div className="space-y-1">
            <Badge tone="brand">
              <Sparkles className="size-3" /> PlayBound Launcher
            </Badge>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
              {gameTitle}
            </h1>
            {editionName && <p className="break-words font-semibold text-primary">{editionName}</p>}
            {address && (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-sm">
                <Server className="size-4 shrink-0 text-emerald-400" aria-label="Server"/>
                <code className="min-w-0 select-all break-all">{address}</code>
                <button type="button" onClick={copyAddress} className="new-button inline-flex min-h-11 items-center gap-2 border border-border px-3 font-bold">
                  <Copy className="size-4" aria-hidden/>Copy address
                </button>
                {notice && <span role="status" className="w-full text-xs text-primary">{notice}</span>}
              </div>
            )}
          </div>
        </div>

        <div role="status" className="space-y-2 rounded-2xl border border-border/60 bg-background/50 p-5">
          <>
            <MonitorPlay className="mx-auto size-7 text-primary"/>
            <p className="font-bold">{!deepLink ? "Server address unavailable" : desktop ? "Check your launcher" : "Continue on a computer"}</p>
            <p className="text-sm text-muted-foreground">
              {!deepLink ? "Choose an available server before joining." : desktop
                ? "Allow your browser to open PlayBound. Check the app for progress or any store prompts."
                : address ? canSend ? "Copy the address for multiplayer. Open the game on another device to join from there." : "Copy this address to join from the game on a computer."
                : canSend ? action === "install" ? "Choose a device and confirm installation there." : "Choose a device to open this game." : "Open this page on a computer to install or play."}
            </p>
          </>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {desktop && deepLink && <button type="button" onClick={()=>firePlayboundDeepLink(deepLink)}
            className="new-button primary inline-flex min-h-12 items-center justify-center gap-2">
            <RotateCw className="size-4"/> Try opening again
          </button>}
          {canSend && <SendToPC install={action==="install"} key={webGameUrl} title={editionName ? gameTitle+" · "+editionName : gameTitle} target={{gameSlug,editionSlug:editionSlug || undefined}}/>}
          {desktop && process.env.NEXT_PUBLIC_PLAYBOUND_PREVIEW !== "1" &&
            <a href={downloadUrl} className="inline-flex min-h-12 items-center gap-2 rounded-full border border-border px-5 text-sm font-bold">
              <Download className="size-4"/> Get the {osLabel} launcher
            </a>}
        </div>
        <div className="pt-2">
          <Link
            href={webEventUrl}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            {eventId ? "Return to event" : editionSlug ? "View edition details" : "View game details"}
          </Link>
        </div>
      </div>
    </div>
  );
}
