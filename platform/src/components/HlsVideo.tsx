"use client";

import { useEffect, useRef, type RefObject, type ReactEventHandler } from "react";

/** Plays HLS (e.g. Steam trailers) in Chrome via hls.js; Safari uses native HLS. */
export function HlsVideo({
  src,
  poster,
  className,
  title,
  /*
   * Defaults describe the Media tab, which is where a trailer is watched: a
   * player with controls that waits to be asked. The hero passes the opposite
   * — a muted, looping backdrop — and nothing else has to change for it.
   */
  controls = true,
  autoPlay = false,
  muted = false,
  loop = false,
  videoRef,
  onVolumeChange,
  onPlay,
  onPause,
  onEnded,
  onError,
}: {
  src: string;
  poster?: string;
  className?: string;
  title?: string;
  controls?: boolean;
  autoPlay?: boolean;
  muted?: boolean;
  loop?: boolean;
  videoRef?: RefObject<HTMLVideoElement | null>;
  onVolumeChange?: ReactEventHandler<HTMLVideoElement>;
  onPlay?: ReactEventHandler<HTMLVideoElement>;
  onPause?: ReactEventHandler<HTMLVideoElement>;
  onEnded?: ReactEventHandler<HTMLVideoElement>;
  /** The stream or file cannot be played at all, not a recoverable stall. */
  onError?: () => void;
}) {
  const internalRef = useRef<HTMLVideoElement>(null);
  const ref = videoRef ?? internalRef;
  // Kept in a ref so a new callback never restarts the stream.
  const errorRef = useRef(onError);
  useEffect(() => {
    errorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;

    const release = () => {
      video.pause();
      video.removeAttribute("src");
      video.load();
    };

    if (video.canPlayType("application/vnd.apple.mpegurl") || !/\.m3u8(\?|$)/i.test(src)) {
      video.src = src;
      return release;
    }

    /*
     * hls.js (~500 KB with its dependencies) is loaded on demand: it was a
     * static import, so every game page shipped it in its main bundle even
     * where native HLS or a plain MP4 made it unnecessary.
     */
    let cancelled = false;
    let destroy: (() => void) | undefined;
    void import("hls.js").then(({ default: Hls }) => {
      if (cancelled) return;
      if (!Hls.isSupported()) {
        video.src = src;
        return;
      }
      const hls = new Hls({ enableWorker: true, lowLatencyMode: false });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) errorRef.current?.();
      });
      hls.loadSource(src);
      hls.attachMedia(video);
      destroy = () => hls.destroy();
    }).catch(() => {
      if (!cancelled) errorRef.current?.();
    });
    return () => {
      cancelled = true;
      destroy?.();
      release();
    };
  }, [src, ref]);

  useEffect(() => {
    const video = ref.current;
    if (!video || !autoPlay) return;
    // Retry when async HLS/native sources become playable. A visible Play
    // control in the hero remains available when browser policy blocks this.
    const play = () => { void video.play().catch(() => {}); };
    video.addEventListener("canplay", play, { once: true });
    if (video.readyState >= 3) play();
    return () => video.removeEventListener("canplay", play);
  }, [autoPlay, src, ref]);

  return (
    <video
      ref={ref}
      controls={controls}
      autoPlay={autoPlay}
      muted={muted}
      onVolumeChange={onVolumeChange}
      onPlay={onPlay}
      onPause={onPause}
      onEnded={onEnded}
      onError={(event) => {
        // Removing the source on unmount also fires an error; only a real one counts.
        if (event.currentTarget.getAttribute("src")) onError?.();
      }}
      loop={loop}
      playsInline
      preload="metadata"
      poster={poster}
      title={title}
      aria-label={title}
      className={className}
    />
  );
}
