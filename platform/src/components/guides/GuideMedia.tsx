"use client";

import Image from "next/image";
import { canOptimizeImage } from "@/lib/imageHosts";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { TrailerFrame } from "@/components/TrailerFrame";
import { Volume2, VolumeX } from "@/components/icons";
import type { GuideClip } from "./trailers";

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A picture that turns into a muted trailer once it is on screen. Stills come
 * first and stay if the trailer cannot play, or if the visitor prefers less motion.
 * `images` are file names in public/guides/img.
 */
export function GuideMedia({
  images,
  catalog = false,
  alt,
  video,
  youtube,
  quiet = false,
  pixelated = false,
  priority = false,
  sizes = "(max-width: 900px) 100vw, 60vw",
  className = "",
  style,
}: {
  images: string[];
  /** Catalog images are URLs. Curated shots use local guide image names. */
  catalog?: boolean;
  alt: string;
  video?: GuideClip;
  youtube?: string;
  /** Backdrops have no sound button. */
  quiet?: boolean;
  pixelated?: boolean;
  priority?: boolean;
  sizes?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const box = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const [shown, setShown] = useState(0);
  const [near, setNear] = useState(false);
  const [wanted, setWanted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    if (!box.current) return;
    const watch = new IntersectionObserver(
      ([entry]) => {
        setNear(entry.isIntersecting);
        if (entry.isIntersecting && !calm()) setWanted(true);
      },
      { rootMargin: "120px" }
    );
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (images.length < 2 || !near || playing || calm()) return;
    const timer = setInterval(() => setShown((n) => (n + 1) % images.length), 5600);
    return () => clearInterval(timer);
  }, [images.length, near, playing]);

  const { src, start = 0, seconds } = video ?? {};
  useEffect(() => {
    const el = player.current;
    if (!wanted || !el || !src) return;
    let cancelled = false;
    let close: (() => void) | undefined;
    const native = !/\.m3u8/.test(src) || el.canPlayType("application/vnd.apple.mpegurl");
    if (native) {
      el.src = src;
      el.addEventListener("loadedmetadata", () => (el.currentTime = start), { once: true });
    } else {
      void import("hls.js").then(({ default: Hls }) => {
        if (cancelled || !Hls.isSupported()) return;
        const hls = new Hls({ startPosition: start, capLevelToPlayerSize: true, maxBufferLength: 16 });
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal) return;
          hls.destroy();
          setPlaying(false);
        });
        hls.loadSource(src);
        hls.attachMedia(el);
        close = () => hls.destroy();
      });
    }
    return () => {
      cancelled = true;
      close?.();
      el.removeAttribute("src");
      el.load();
    };
  }, [wanted, src, start]);

  useEffect(() => {
    const el = player.current;
    if (!el || !wanted) return;
    if (!near) {
      el.pause();
      return;
    }
    const play = () => void el.play().catch(() => {});
    play();
    el.addEventListener("canplay", play);
    return () => el.removeEventListener("canplay", play);
  }, [near, wanted]);

  return (
    <div
      ref={box}
      className={`media kb ${pixelated ? "pix" : ""} ${playing ? "playing" : ""} ${className}`}
      style={style}
    >
      {images.map((name, i) =>
        i === 0 || near || i === shown ? (
          <Image
            key={name}
            src={catalog ? name : `/guides/img/${name}.webp`}
            unoptimized={catalog && !canOptimizeImage(name)}
            onError={catalog ? event => { event.currentTarget.style.visibility = "hidden"; } : undefined}
            alt={i === 0 ? alt : ""}
            fill
            sizes={sizes}
            priority={priority && i === 0}
            className={i === shown ? "on" : ""}
          />
        ) : null
      )}
      {src ? (
        <video
          ref={player}
          muted={muted}
          loop
          playsInline
          preload="none"
          aria-label={alt ? `${alt}, trailer` : "Game trailer"}
          onPlaying={() => setPlaying(true)}
          onTimeUpdate={(event) => {
            const el = event.currentTarget;
            // Once someone turns the sound on, let the trailer run.
            if (muted && seconds && el.currentTime > start + seconds) el.currentTime = start;
          }}
        />
      ) : null}
      {youtube && wanted ? (
        <TrailerFrame
          src={`https://www.youtube-nocookie.com/embed/${youtube}?autoplay=1&mute=1&loop=1&playlist=${youtube}&playsinline=1&rel=0`}
          title={`${alt} trailer`}
          allow="autoplay; encrypted-media; fullscreen"
          allowFullScreen
          onLoad={() => setTimeout(() => setPlaying(true), 900)}
        />
      ) : null}
      {src && !quiet && playing ? (
        <button type="button" className="snd" onClick={() => setMuted(!muted)}>
          {muted ? <VolumeX className="ic" /> : <Volume2 className="ic" />}
          {muted ? "Sound off" : "Sound on"}
        </button>
      ) : null}
    </div>
  );
}
