"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type TouchEvent } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Maximize, Minimize, Play, Volume2, VolumeX } from "lucide-react";
import { HlsVideo } from "@/components/HlsVideo";
import { TrailerFrame } from "@/components/TrailerFrame";
import { canOptimizeImage } from "@/lib/imageHosts";
import { playingEmbedUrl, type HeroMediaItem } from "@/lib/mediaEmbed";

/**
 * The game page media panel: a stage, one row of controls and a strip of
 * thumbnails. The launcher builds the same markup in renderer/heroMedia.js and
 * both use the classes in app/game-media.css.
 *
 * Nothing plays until the visitor asks. A trailer shows as a still with a Play
 * button, so opening a game page costs an image rather than a video stream,
 * and pressing Play is the gesture that lets it start with sound.
 *
 * The Media tab is a second, complete view of the same URLs.
 */
export function GameHeroMedia({
  items,
  title,
  cover,
}: {
  items: HeroMediaItem[];
  title: string;
  cover?: string | null;
}) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [embedReady, setEmbedReady] = useState(false);
  const [muted, setMuted] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const { supported: canFullscreen, active: fullscreen } = useFullscreen(panelRef);

  const count = items.length;
  const shots = items.flatMap((entry) => (entry.type === "image" ? [entry.src] : []));
  const videoCount = count - shots.length;
  const item = items[index];

  /** Stills for a trailer: a screenshot, then the provider's own frame, then the cover. */
  function stillsFor(position: number): string[] {
    const entry = items[position];
    if (entry.type === "image") return [entry.src];
    return [shots[position % (shots.length || 1)], entry.type === "embed" ? entry.poster : null, cover].filter(
      (src): src is string => Boolean(src)
    );
  }

  function show(next: number) {
    const target = (next + count) % count;
    setIndex(target);
    setPlaying(false);
    setFailed(false);
    // Have the following screenshot ready, so stepping through is instant.
    const following = items[(target + 1) % count];
    if (following.type === "image") new window.Image().src = following.src;
  }

  function play() {
    setFailed(false);
    setEmbedReady(false);
    setPlaying(true);
    // The Play button is about to unmount; keep keyboard focus in the panel.
    panelRef.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    const strip = stripRef.current;
    const thumb = strip?.children[index] as HTMLElement | undefined;
    if (!strip || !thumb) return;
    // Scrolls the strip alone. scrollIntoView would move the page as well.
    const left = thumb.offsetLeft - (strip.clientWidth - thumb.offsetWidth) / 2;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    strip.scrollTo({ left, behavior: reduced ? "auto" : "smooth" });
  }, [index, fullscreen]);

  if (!item) return null;

  function onKeyDown(event: KeyboardEvent) {
    // The player's own arrow keys seek; leave them alone.
    if (count < 2 || event.target instanceof HTMLVideoElement) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    show(index + (event.key === "ArrowLeft" ? -1 : 1));
  }

  function onTouchEnd(event: TouchEvent) {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start || playing || count < 2) return;
    const dx = event.changedTouches[0].clientX - start.x;
    const dy = event.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) show(index + (dx < 0 ? 1 : -1));
  }

  const isImage = item.type === "image";
  const label = isImage
    ? `Screenshot ${index - videoCount + 1} / ${shots.length}`
    : `Video ${index + 1} / ${videoCount}`;

  return (
    <div
      ref={panelRef}
      className="game-media"
      tabIndex={-1}
      role="group"
      aria-roledescription="carousel"
      aria-label={`${title} media`}
      onKeyDown={onKeyDown}
    >
      <div
        className="game-media-stage"
        style={cover ? { backgroundImage: `url(${JSON.stringify(cover)})` } : undefined}
        onTouchStart={(event) => {
          touchStart.current =
            event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
        }}
        onTouchEnd={onTouchEnd}
      >
        {isImage || !playing || failed || item.type === "embed" ? (
          <Still
            key={`${index}-${item.src}`}
            sources={stillsFor(index)}
            alt={isImage ? `${title} screenshot ${index - videoCount + 1} of ${shots.length}` : ""}
          />
        ) : (
          <HlsVideo
            key={item.src}
            videoRef={videoRef}
            src={item.src}
            poster={stillsFor(index)[0]}
            title={`${title} trailer`}
            autoPlay
            muted={muted}
            onVolumeChange={(event) => setMuted(event.currentTarget.muted || event.currentTarget.volume === 0)}
            onEnded={() => setPlaying(false)}
            onError={() => setFailed(true)}
          />
        )}
        {item.type === "embed" && playing ? (
          // The still stays underneath until the provider's page is there.
          <TrailerFrame
            key={item.src}
            src={playingEmbedUrl(item.embedUrl)}
            title={`${title} trailer`}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            data-ready={embedReady}
            onLoad={() => setEmbedReady(true)}
          />
        ) : null}
        {!isImage && !playing ? (
          <button type="button" className="game-media-play" onClick={play}>
            <span>
              <Play aria-hidden /> Play video
            </span>
          </button>
        ) : null}
        {failed ? (
          <div className="game-media-message" role="alert">
            <p>This video could not be played.</p>
            <button type="button" onClick={play}>
              Try again
            </button>
          </div>
        ) : null}
      </div>

      <div className="game-media-bar">
        {count > 1 ? (
          <button type="button" aria-label="Previous media" onClick={() => show(index - 1)}>
            <ChevronLeft aria-hidden />
          </button>
        ) : null}
        <span className="game-media-count" aria-live="polite">
          {label}
        </span>
        {item.type === "video" && playing && !failed ? (
          <button
            type="button"
            className="game-media-sound"
            aria-label={muted ? "Turn video sound on" : "Turn video sound off"}
            onClick={() => {
              const video = videoRef.current;
              if (!video) return;
              // Applied inside the click, which is what lets browsers allow sound.
              if (muted && video.volume === 0) video.volume = 1;
              video.muted = !muted;
              setMuted(!muted);
            }}
          >
            {muted ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
            <span>{muted ? "Sound off" : "Sound on"}</span>
          </button>
        ) : null}
        {item.type === "embed" && playing ? (
          // For videos that cannot be embedded, and networks that block the player.
          <a href={item.src} target="_blank" rel="noreferrer">
            <ExternalLink aria-hidden /> {item.kind === "youtube" ? "YouTube" : "Vimeo"}
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        ) : null}
        {canFullscreen ? (
          <button
            type="button"
            aria-label={fullscreen ? "Exit full screen" : "Full screen"}
            onClick={() => {
              const change = fullscreen ? document.exitFullscreen() : panelRef.current?.requestFullscreen();
              void change?.catch(() => {});
            }}
          >
            {fullscreen ? <Minimize aria-hidden /> : <Maximize aria-hidden />}
          </button>
        ) : null}
        {count > 1 ? (
          <button type="button" aria-label="Next media" onClick={() => show(index + 1)}>
            <ChevronRight aria-hidden />
          </button>
        ) : null}
      </div>

      {count > 1 ? (
        <div ref={stripRef} className="game-media-strip" role="group" aria-label="Videos and screenshots">
          {items.map((entry, i) => (
            <button
              key={`${i}-${entry.src}`}
              type="button"
              aria-pressed={i === index}
              aria-label={entry.type === "image" ? `Screenshot ${i - videoCount + 1}` : `Video ${i + 1}`}
              onClick={() => show(i)}
            >
              <Thumb sources={stillsFor(i)} alt={entry.type === "image" ? `${title} screenshot` : `${title} trailer preview`} />
              <span aria-hidden>
                {entry.type === "image" ? (
                  `Photo ${i - videoCount + 1}`
                ) : (
                  <>
                    <Play fill="currentColor" /> {i + 1}
                  </>
                )}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Full-size art that steps down its list when a file is gone, leaving the cover behind it. */
function Still({ sources, alt }: { sources: string[]; alt: string }) {
  const [attempt, setAttempt] = useState(0);
  const src = sources[attempt];
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} draggable={false} onError={() => setAttempt(attempt + 1)} />;
}

/** The same art through the image optimizer: a strip must not download full-size screenshots. */
function Thumb({ sources, alt }: { sources: string[]; alt: string }) {
  const [attempt, setAttempt] = useState(0);
  const src = sources[attempt];
  if (!src) return null;
  return (
    <Image
      src={src}
      alt={alt}
      width={128}
      height={72}
      unoptimized={!canOptimizeImage(src)}
      draggable={false}
      onError={() => setAttempt(attempt + 1)}
    />
  );
}

function subscribeFullscreen(notify: () => void) {
  document.addEventListener("fullscreenchange", notify);
  return () => document.removeEventListener("fullscreenchange", notify);
}

/** iPhones cannot make an element full screen; their video player has its own button. */
function useFullscreen(panel: { current: HTMLElement | null }) {
  const supported = useSyncExternalStore(subscribeFullscreen, () => Boolean(document.fullscreenEnabled), () => false);
  const active = useSyncExternalStore(
    subscribeFullscreen,
    () => document.fullscreenElement !== null && document.fullscreenElement === panel.current,
    () => false
  );
  return { supported, active };
}
