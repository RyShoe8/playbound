"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play, Volume2, VolumeX } from "@/components/icons";
import type { HeroMediaItem } from "@/lib/mediaEmbed";

type YouTubePlayer = {
  playVideo(): void; pauseVideo(): void; mute(): void; unMute(): void;
  setVolume(value: number): void; isMuted(): boolean; destroy(): void;
};
type VimeoPlayer = {
  ready(): Promise<void>; play(): Promise<void>; pause(): Promise<void>;
  setMuted(value: boolean): Promise<boolean>; setVolume(value: number): Promise<number>; destroy(): Promise<void>;
  on(event: string, handler: (data: { volume?: number; muted?: boolean }) => void): void;
};
type PlayerWindow = Window & {
  onYouTubeIframeAPIReady?: () => void;
  YT?: { Player: new (element: HTMLElement, options: {
    videoId: string; host: string; playerVars: Record<string, string | number>;
    events: { onReady(): void; onStateChange(event: { data: number }): void; onError(): void };
  }) => YouTubePlayer };
  Vimeo?: { Player: new (element: HTMLElement, options: Record<string, string | number | boolean>) => VimeoPlayer };
};
const loads = new Map<string, Promise<void>>();

function loadPlayer(kind: "youtube" | "vimeo"): Promise<void> {
  const win = window as PlayerWindow;
  if (kind === "youtube" ? win.YT?.Player : win.Vimeo?.Player) return Promise.resolve();
  const existing = loads.get(kind);
  if (existing) return existing;
  const task = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = kind === "youtube" ? "https://www.youtube.com/iframe_api" : "https://player.vimeo.com/api/player.js";
    script.async = true;
    const timer = window.setTimeout(() => fail(), 20000);
    const done = () => { window.clearTimeout(timer); resolve(); };
    const fail = () => { window.clearTimeout(timer); script.remove(); reject(new Error("Video player unavailable")); };
    if (kind === "youtube") {
      const previous = win.onYouTubeIframeAPIReady;
      win.onYouTubeIframeAPIReady = () => { try { previous?.(); } finally { done(); } };
    } else script.onload = done;
    script.onerror = fail;
    document.head.appendChild(script);
  }).catch((error: unknown) => { loads.delete(kind); throw error; });
  loads.set(kind, task);
  return task;
}

export function HeroEmbedVideo({ item, title, poster }: {
  poster?: string | null;
  item: Extract<HeroMediaItem, { type: "embed" }>; title: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const control = useRef<{ sound(muted: boolean): Promise<void>; play(): Promise<void>; pause(): Promise<void> } | null>(null);
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const backdrop = poster || item.poster;

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => void) | undefined;
    const root = host.current;
    if (!root) return;
    if (failed) return;
    const fail = () => { if (!cancelled) setFailed(true); };
    // A provider can load its SDK and never finish loading the iframe.
    const timeout = window.setTimeout(fail, 25000);
    void loadPlayer(item.kind).then(() => {
      if (cancelled) return;
      const mount = document.createElement("div");
      root.appendChild(mount);
      const win = window as PlayerWindow;
      const id = new URL(item.embedUrl).pathname.split("/").pop()!;
      if (item.kind === "youtube") {
        const player = new win.YT!.Player(mount, {
          videoId: id, host: "https://www.youtube-nocookie.com",
          playerVars: { autoplay: 1, mute: 1, playsinline: 1, controls: 1, loop: 1, playlist: id, origin: window.location.origin },
          events: {
            onReady: () => {
              if (cancelled) return;
              player.mute(); player.playVideo(); window.clearTimeout(timeout); setReady(true);
              const frame = root.querySelector("iframe");
              if (frame) { frame.title = `${title} trailer`; frame.setAttribute("allow", "autoplay; encrypted-media; picture-in-picture; fullscreen"); }
            },
            onStateChange: ({ data }) => { if (!cancelled) { setPlaying(data === 1); setMuted(player.isMuted()); } },
            onError: fail,
          },
        });
        control.current = {
          sound: async (value) => { if (value) player.mute(); else { player.setVolume(100); player.unMute(); } setMuted(value); },
          play: async () => player.playVideo(), pause: async () => player.pauseVideo(),
        };
        const volumeTimer = window.setInterval(() => { if (!cancelled && typeof player.isMuted === "function") setMuted(player.isMuted()); }, 750);
        destroy = () => { window.clearInterval(volumeTimer); player.destroy(); };
      } else {
        const frame = document.createElement("iframe");
        frame.src = `${item.embedUrl}?autoplay=1&muted=1&loop=1&playsinline=1`;
        frame.title = `${title} trailer`;
        frame.allow = "autoplay; fullscreen; picture-in-picture";
        frame.allowFullscreen = true;
        mount.appendChild(frame);
        // Wrapping the existing iframe avoids an extra oEmbed request.
        const player = new win.Vimeo!.Player(frame, {});
        player.on("play", () => { if (!cancelled) setPlaying(true); });
        player.on("pause", () => { if (!cancelled) setPlaying(false); });
        player.on("volumechange", (data) => { if (!cancelled) setMuted(data.muted === true || data.volume === 0); });
        player.on("error", fail);
        void player.ready().then(() => {
          if (cancelled) return;
          window.clearTimeout(timeout); setReady(true);
          const frame = root.querySelector("iframe");
          if (frame) frame.title = `${title} trailer`;
          void player.play().catch(() => {});
        }).catch(fail);
        control.current = {
          sound: async (value) => { if (!value) await player.setVolume(1); await player.setMuted(value); if (!cancelled) setMuted(value); },
          play: () => player.play(), pause: () => player.pause(),
        };
        destroy = () => { void player.destroy().catch(() => {}); };
      }
    }).catch(fail);
    return () => { window.clearTimeout(timeout); cancelled = true; control.current = null; destroy?.(); root.replaceChildren(); };
  }, [item.kind, item.src, item.embedUrl, title, failed]);

  const buttonClass = "pointer-events-auto flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full bg-black/75 px-3 text-sm font-semibold text-white shadow-sm backdrop-blur-sm hover:bg-black/90 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
  return <>
    {(!ready || failed) && backdrop && (
      <img src={backdrop} alt={`${title} trailer preview`} className="absolute inset-0 h-full w-full object-cover" />
    )}
    <div ref={host} aria-hidden={!ready || failed} className={`relative h-full w-full [&_iframe]:h-full [&_iframe]:w-full [&>div]:h-full [&>div]:w-full ${!ready || failed ? "invisible" : ""}`} />
    {failed ? <div className="absolute inset-0 flex items-center justify-center bg-black/30 p-5 text-white">
      <button type="button" className={buttonClass} onClick={()=>{
        setPlaying(false); setMuted(true); setReady(false);
        setFailed(false);
      }}>Retry trailer</button>
    </div> : <div className="pb-reel-playback absolute right-3 top-3 z-20 flex gap-2">
      <button type="button" disabled={!ready} className={buttonClass} aria-label={playing ? "Pause video" : "Play video"} onClick={() => {
        const player = control.current;
        if (player) void (playing ? player.pause() : player.play()).catch(() => {});
      }}>{playing ? <Pause className="size-5" /> : <Play className="size-5" />}</button>
      <button type="button" disabled={!ready} className={buttonClass} aria-label={muted ? "Turn video sound on" : "Turn video sound off"} aria-pressed={!muted} onClick={() => {
        const player = control.current;
        if (player) { void player.sound(!muted).catch(() => {}); if (muted) void player.play().catch(() => {}); }
      }}>
        {muted ? <VolumeX className="size-5" aria-hidden /> : <Volume2 className="size-5" aria-hidden />}
        <span>{muted ? "Sound off" : "Sound on"}</span>
      </button>
    </div>}
  </>;
}
