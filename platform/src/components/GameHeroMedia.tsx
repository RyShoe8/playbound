"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Play, Pause, Volume2, VolumeX } from "@/components/icons";
import { HeroEmbedVideo } from "@/components/HeroEmbedVideo";
import { HlsVideo } from "@/components/HlsVideo";

/**
 * The game page hero, as a Steam-style reel of trailers and screenshots.
 *
 * Website only — the launcher renders its own hero and does not use this. The
 * Media tab is untouched: this is a second view of the same URLs, not a
 * replacement for the place people go to look through everything.
 *
 * Two things shape the design.
 *
 * **The hero has words on it.** Title, tagline and the install buttons sit
 * above this, over a gradient. So a slide is a backdrop first and a video
 * player second: initially muted, looping, with an optional sound control,
 * nothing that competes with the
 * text or moves under someone's cursor while they aim for Install.
 *
 * Only the active slide mounts a player. All video types start muted and
 * expose explicit playback and sound controls.
 */

export type HeroMediaItem =
  | { type: "image"; src: string }
  | { type: "video"; kind: "direct" | "hls"; src: string }
  | { type: "embed"; kind: "youtube" | "vimeo"; src: string; embedUrl: string; poster: string | null };

export function GameHeroMedia({
  items,
  title,
  poster,
}: {
  items: HeroMediaItem[];
  title: string;
  poster?: string | null;
}) {
  const [index, setIndex] = useState(0);
  const frameRef = useRef<HTMLDivElement>(null);

  const count = items.length;
  const go = useCallback(
    (delta: number) => {
      if (count < 2) return;
      // Wrapping is what makes the arrows always useful; a reel that dead-ends
      // on the last screenshot just looks broken.
      setIndex((i) => (i + delta + count) % count);
    },
    [count]
  );

  useEffect(() => {
    if (count < 2) return;
    function onKey(event: KeyboardEvent) {
      /*
       * Only when the reel has focus. These are the arrow keys — taking them
       * globally would hijack scrolling for anyone reading further down the
       * page, and this is decoration at the top of it.
       */
      if (!frameRef.current?.contains(document.activeElement)) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        go(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        go(1);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count, go]);

  const item = items[index];
  if (!item) return null;

  return (
    <div
      ref={frameRef}
      className="pb-reel absolute inset-0"
      // Focusable so the arrow keys have somewhere to belong, and labelled so
      // it is not an anonymous tab stop.
      tabIndex={0}
      role="group"
      aria-roledescription="carousel"
      aria-label={`${title} media`}
    >
      {/* Media must not contribute its intrinsic dimensions to the preview grid row. */}
      <div className="pb-reel-frame absolute inset-0 overflow-hidden">
        <Slide item={item} title={title} poster={items.find(entry=>entry.type==="image")?.src || poster} position={index + 1} count={count} />
      </div>

      {count > 1 ? (
        <>
          <ReelButton side="left" label="Previous media" onClick={() => go(-1)} />
          <label className="pb-reel-picker hidden">
            <span aria-hidden="true">{index+1} / {count}</span>
            <select aria-label="Choose media" value={index} onChange={event=>setIndex(Number(event.target.value))}>
              {items.map((entry,i)=><option value={i} key={i}>{i+1}. {entry.type==="image"?"Screenshot":"Video"}</option>)}
            </select>
          </label>
          <ReelButton side="right" label="Next media" onClick={() => go(1)} />

          {/*
            * Low and centred, clear of the title block on the left and the
            * install buttons on the right.
            */}
          <div className="pb-reel-dots pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center">
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-black/40 px-2.5 py-1.5 backdrop-blur-sm">
              {items.map((entry, i) => (
                <button
                  key={`${entry.type}-${i}`}
                  type="button"
                  onClick={() => {
                    setIndex(i);
                  }}
                  aria-label={`Show ${entry.type === "image" ? "screenshot" : "video"} ${i + 1} of ${count}`}
                  aria-current={i === index}
                  className={`h-1.5 rounded-full transition-all ${
                    i === index ? "w-5 bg-white" : "w-1.5 bg-white/50 hover:bg-white/80"
                  }`}
                />
              ))}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

function ReelButton({
  side,
  label,
  onClick,
}: {
  side: "left" | "right";
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`absolute top-1/2 z-10 rounded-full bg-black/40 p-2 text-white/90 backdrop-blur-sm transition hover:bg-black/70 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
        side === "left" ? "left-2 sm:left-4" : "right-2 sm:right-4"
      }`}
    >
      {side === "left" ? <ChevronLeft className="size-5" /> : <ChevronRight className="size-5" />}
    </button>
  );
}

function Slide({
  item,
  title,
  poster,
  position,
  count,
}: {
  item: HeroMediaItem;
  title: string;
  poster?: string | null;
  position: number;
  count: number;
}) {
  if (item.type === "image") {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={item.src} alt={count > 1 ? `${title} screenshot ${position} of ${count}` : `${title} screenshot`} className="h-full w-full object-contain" />
    );
  }

  if (item.type === "video") {
    return <HeroVideo key={item.src} src={item.src} poster={poster} title={title} />;
  }

  return <HeroEmbedVideo key={item.src} item={item} title={title} poster={poster} />;
}

function HeroVideo({ src, poster, title }: { src: string; poster?: string | null; title: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const [paused, setPaused] = useState(true);

  function toggleSound() {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !(video.muted || video.volume === 0);
    // Apply within the click gesture so browsers permit audible playback.
    video.muted = nextMuted;
    if (!nextMuted && video.volume === 0) video.volume = 1;
    setMuted(nextMuted);
    if (!nextMuted && video.paused) void video.play().catch(() => {});
  }

  return (
    <>
      <HlsVideo
        videoRef={videoRef}
        src={src}
        poster={poster || undefined}
        title={`${title} trailer`}
        controls={false}
        autoPlay
        muted={muted}
        onPlay={() => setPaused(false)}
        onPause={() => setPaused(true)}
        onVolumeChange={(event) => setMuted(event.currentTarget.muted || event.currentTarget.volume === 0)}
        loop
        className="h-full w-full object-contain"
      />
      <div className="pb-reel-playback absolute right-3 top-3 z-20 flex gap-2">
      <button type="button" onClick={() => {
        const video = videoRef.current;
        if (!video) return;
        if (video.paused) void video.play().catch(() => {});
        else video.pause();
      }} aria-label={paused ? "Play video" : "Pause video"} className="pointer-events-auto flex min-h-11 min-w-11 items-center justify-center rounded-full bg-black/75 px-3 text-white focus-visible:outline-2 focus-visible:outline-white">
        {paused ? <Play className="size-5" /> : <Pause className="size-5" />}
      </button>
      <button
        type="button"
        onClick={toggleSound}
        aria-label={muted ? "Turn video sound on" : "Turn video sound off"}
        aria-pressed={!muted}
        className="pointer-events-auto flex min-h-11 min-w-11 items-center gap-2 rounded-full bg-black/75 px-3 text-sm font-semibold text-white shadow-sm backdrop-blur-sm transition hover:bg-black/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        {muted ? <VolumeX className="size-5" aria-hidden="true" /> : <Volume2 className="size-5" aria-hidden="true" />}
        <span>{muted ? "Sound off" : "Sound on"}</span>
      </button>
      </div>
    </>
  );
}
