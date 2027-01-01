"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type TouchEvent } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Maximize, Minimize, Play, Volume2, VolumeX } from "@/components/icons";
import { HlsVideo } from "@/components/HlsVideo";
import { TrailerFrame } from "@/components/TrailerFrame";
import { canOptimizeImage } from "@/lib/imageHosts";
import type { EditionShowcase } from "@/lib/artwork/editionShowcase";
import { autoplayEmbedUrl, type HeroMediaItem } from "@/lib/mediaEmbed";

/**
 * The game page media panel: a stage, one row of controls and a strip of
 * thumbnails. The launcher builds the same markup in renderer/heroMedia.js and
 * both use the classes in app/game-media.css.
 *
 * A trailer starts by itself, always with the sound off, and loops until the
 * visitor moves on. Choosing another trailer starts that one muted as well.
 *
 * This is the whole gallery: game and edition pages have no Media tab.
 */
export function GameHeroMedia({
  items: gallery,
  wide,
  scene,
  showcase,
  arcade,
  logoBackdrop,
  logo,
  title,
  cover,
}: {
  items: HeroMediaItem[];
  wide?: string;
  scene?: "game" | "edition";
  showcase?: EditionShowcase;
  arcade?: { screenshot: string; logo: string };
  logo?: string;
  logoBackdrop?: "light";
  title: string;
  cover?: string | null;
}) {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState(false);
  const [embedReady, setEmbedReady] = useState(false);
  const [muted, setMuted] = useState(true);
  const panelRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  // Players mount after hydration, so none of their load and play events are missed.
  const autoplay = useSyncExternalStore(subscribePreview, canPreview, () => false);
  const [requested,setRequested] = useState(false);
  useEffect(()=>{
    const stop=()=>{ setRequested(false); setMuted(true); };
    window.addEventListener("pb-voice-change",stop);
    document.addEventListener("visibilitychange",stop);
    return ()=>{
      window.removeEventListener("pb-voice-change",stop);
      document.removeEventListener("visibilitychange",stop);
    };
  },[]);
  const { supported: canFullscreen, active: fullscreen } = useFullscreen(panelRef);

  const artwork = showcase?.landscape || showcase?.image || arcade?.screenshot || wide || logo;
  const mark = showcase ? showcase.wordmark || logo : arcade?.logo || (scene && wide ? logo : undefined);
  const shots = gallery.flatMap(entry => entry.type === "image" ? [entry.src] : []);
  const videoCount = gallery.length - shots.length;
  const showArt = !!artwork && (!!arcade || !!mark || (!videoCount && !shots.includes(artwork)));
  const artIndex = showArt ? videoCount : -1;
  const items = gallery.slice();
  if (artwork && showArt) items.splice(artIndex, 0, { type: "image", src: artwork });
  const count = items.length;
  const item = items[index];

  /** Stills for a trailer: a screenshot, then the provider's own frame, then the cover. */
  function stillsFor(position: number): string[] {
    const entry = items[position];
    if (entry.type === "image") {
      return position === artIndex
        ? [entry.src, arcade ? wide : shots.find(src => src !== entry.src), cover].filter((src): src is string => !!src)
        : wide && cover && cover !== entry.src ? [entry.src,cover] : [entry.src];
    }
    return [position === 0 ? wide : null, shots[position % (shots.length || 1)], entry.type === "embed" ? entry.poster : null, cover].filter(
      (src): src is string => Boolean(src)
    );
  }

  /** Every trailer begins the same way: muted, with its still up until it is ready. */
  function start() {
    setFailed(false);
    setEmbedReady(false);
    setMuted(true);
  }

  function show(next: number) {
    const target = (next + count) % count;
    if (target !== index) {start();setRequested(false);}
    setIndex(target);
    // Have the following screenshot ready, so stepping through is instant.
    const following = items[(target + 1) % count];
    if (autoplay && following.type === "image") new window.Image().src = following.src;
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
  const isImage = item.type === "image";
  const playing = (requested || autoplay) && !isImage && !failed;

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
    if (!start || !isImage || count < 2) return;
    const dx = event.changedTouches[0].clientX - start.x;
    const dy = event.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) show(index + (dx < 0 ? 1 : -1));
  }

  const photoNumber = (i: number) => i - videoCount + 1 - Number(showArt);
  const photoLabel = (i: number) => i === artIndex ? "Artwork" : "Screenshot " + photoNumber(i);
  const label = isImage
    ? index === artIndex ? "Artwork" : photoLabel(index) + " / " + shots.length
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
        data-logo-backdrop={logoBackdrop}
        style={cover && !artwork ? { backgroundImage: `url(${JSON.stringify(cover)})` } : undefined}
        onTouchStart={(event) => {
          touchStart.current =
            event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
        }}
        onTouchEnd={onTouchEnd}
      >
        {!playing || item.type !== "video" ? (
          <Still
            key={`${index}-${item.src}`}
            logo={logo}
            arcade={index === artIndex && !!arcade}
            mark={index === artIndex ? mark : undefined}
            showcase={isImage && item.src === showcase?.image ? showcase : undefined}
            sources={stillsFor(index)}
            alt={isImage ? `${title} ${label}` : ""}
          />
        ) : (
          <HlsVideo
            key={item.src}
            videoRef={videoRef}
            src={item.src}
            poster={stillsFor(index)[0]}
            title={`${title} trailer`}
            autoPlay
            loop
            muted={muted}
            onVolumeChange={(event) => setMuted(event.currentTarget.muted || event.currentTarget.volume === 0)}
            onError={() => setFailed(true)}
          />
        )}
        {item.type === "embed" && playing ? (
          // The still stays underneath until the provider's page is there.
          <TrailerFrame
            key={item.src}
            src={autoplayEmbedUrl(item.embedUrl)}
            title={`${title} trailer`}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            data-ready={embedReady}
            onLoad={() => setEmbedReady(true)}
          />
        ) : null}
        {!playing && !failed && !isImage ? (
          <div className="game-media-message"><button type="button" onClick={()=>{start();setRequested(true);}}>Play trailer</button></div>
        ) : null}
        {failed ? (
          <div className="game-media-message" role="alert">
            <p>This video could not be played.</p>
            <button type="button" onClick={()=>{start();setRequested(true);}}>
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
        {item.type === "video" && playing ? (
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
              aria-label={entry.type === "image" ? photoLabel(i) : `Video ${i + 1}`}
              onClick={() => show(i)}
            >
              <Thumb arcade={i === artIndex && !!arcade} logo={logo} sources={stillsFor(i)} alt={entry.type === "image" ? `${title} ${photoLabel(i)}` : `${title} trailer preview`} />
              <span aria-hidden>
                {entry.type === "image" ? (
                  i === artIndex ? "Art" : "Photo " + photoNumber(i)
                ) : (
                  <>
                    <Play /> {i + 1}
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
type StillProps = { sources: string[]; alt: string; logo?: string; arcade?: boolean };
const logoStyle = { objectFit: "scale-down", background: "#0b1729" } as const;

function Still({ sources, alt, logo, mark, arcade, showcase }: StillProps & { mark?: string; showcase?: EditionShowcase }) {
  const [attempt, setAttempt] = useState(0);
  const src = sources[attempt];
  if (!src) return null;
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={arcade && attempt === 0 ? "game-media-arcade" : undefined} src={src} style={src === logo ? logoStyle : undefined} alt={alt} draggable={false} onError={() => setAttempt(attempt + 1)} />
      {showcase?.reference && attempt === 0 && <span className="game-media-source">Base game preview</span>}
      {showcase?.source && attempt === 0 && (
        <a className="game-media-source" href={showcase.source} target="_blank" rel="noopener noreferrer">
          {showcase.author ? "YouTube · " + showcase.author : "Image source"} ↗
        </a>
      )}
      {mark && attempt === 0 && (
        <span className="game-media-mark" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={mark} src={mark} alt={`${alt} title logo`} draggable={false} onError={event => { event.currentTarget.parentElement!.hidden = true; }} />
        </span>
      )}
    </>
  );
}

/** The same art through the image optimizer: a strip must not download full-size screenshots. */
function Thumb({ sources, alt, logo, arcade }: StillProps) {
  const [attempt, setAttempt] = useState(0);
  const src = sources[attempt];
  if (!src) return null;
  return (
    <Image
      className={arcade && attempt === 0 ? "game-media-arcade" : undefined}
      src={src}
      alt={alt}
      style={src === logo ? logoStyle : undefined}
      width={128}
      height={72}
      unoptimized={!canOptimizeImage(src)}
      draggable={false}
      onError={() => setAttempt(attempt + 1)}
    />
  );
}

function canPreview() {
  return !document.hidden && !document.documentElement.hasAttribute("data-party-voice") &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
    !(navigator as Navigator & {connection?:{saveData?:boolean}}).connection?.saveData;
}
function subscribePreview(refresh:()=>void) {
  const motion=window.matchMedia("(prefers-reduced-motion: reduce)");
  motion.addEventListener("change",refresh);
  document.addEventListener("visibilitychange",refresh);
  window.addEventListener("pb-voice-change",refresh);
  return ()=>{
    motion.removeEventListener("change",refresh);
    document.removeEventListener("visibilitychange",refresh);
    window.removeEventListener("pb-voice-change",refresh);
  };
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
