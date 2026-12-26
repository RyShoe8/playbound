/**
 * Streamed (HLS) trailers in the launcher.
 *
 * Steam's store trailers are HLS playlists (.m3u8). Electron's Chromium cannot
 * play HLS on its own, so a <video src="…m3u8"> stayed black — every game whose
 * trailer came from Steam (Blastlane Racers, for one) had no working video in
 * the launcher while the website, which uses hls.js, played it fine. This uses
 * the same library, vendored in renderer/vendor (hls.js 1.6.16, Apache-2.0),
 * and loads it only when an HLS video is actually shown.
 *
 * It must be the full build, not hls.light. Steam's trailers carry their sound
 * as a separate audio rendition (EXT-X-MEDIA TYPE=AUDIO), and the light build
 * leaves out alternate-audio support, so every Steam trailer played silently
 * and "Sound on" did nothing.
 */

export function isHlsUrl(src) {
  return /\.m3u8(\?|$)/i.test(String(src || ""));
}

const streams = new WeakMap();
const suspended = new WeakMap();
const previews = ".game-media-stage video, .media-video-frame video, .game-media-stage iframe";

// Only catalog trailers. In particular, a Couch or Remote Play video must
// keep decoding even if its host has sent the launcher to the tray.
function suspendPreview(player) {
  if (player.tagName === "IFRAME") {
    if (player.hasAttribute("src") && !suspended.has(player)) {
      suspended.set(player, { src: player.src });
      player.removeAttribute("src");
    }
    return;
  }
  if (player.srcObject || player === document.pictureInPictureElement) return;
  const state = suspended.get(player) || {};
  suspended.set(player, state);
  const stream = streams.get(player);
  if (stream?.bufferingEnabled) {
    state.buffering = true;
    stream.pauseBuffering();
  }
  if (!player.paused && !player.ended) {
    state.playing = true;
    player.pause();
  }
}

function onPreviewStart({ target }) {
  if (target.matches?.(previews)) suspendPreview(target);
}

// A full-window web game and background play can overlap. Closing either
// one should only resume trailers after the other has finished too.
const quietReasons = new Set();
export function quietTrailers(quiet, reason = "background") {
  if (quiet) quietReasons.add(reason);
  else quietReasons.delete(reason);
  if (!quiet && quietReasons.size) return;
  // A page finishing its render in the background can start a new trailer.
  for (const event of ["play", "load"]) {
    if (quiet) document.addEventListener(event, onPreviewStart, true);
    else document.removeEventListener(event, onPreviewStart, true);
  }
  for (const player of document.querySelectorAll(previews)) {
    if (quiet) {
      suspendPreview(player);
      continue;
    }
    const state = suspended.get(player);
    if (!state) continue;
    suspended.delete(player);
    const hidden = player.closest("[hidden]");
    if (state.src) {
      if (player.hasAttribute("src")) continue;
      // Let the game page restore it if the player switched tabs.
      if (hidden) player.dataset.heroSrc = state.src;
      else player.src = state.src;
    } else {
      if (state.buffering) streams.get(player)?.resumeBuffering();
      if (state.playing && !hidden && !player.srcObject) void player.play()?.catch(() => {});
    }
  }
}

export function releaseTrailer(video) {
  suspended.delete(video);
  streams.get(video)?.destroy();
  streams.delete(video);
  video.pause();
  video.removeAttribute("src");
  video.load();
}

export function discardTrailers(root) {
  const players = root?.querySelectorAll("video, iframe") || [];
  for (const player of players) {
    if (player.tagName === "VIDEO") releaseTrailer(player);
    player.remove();
  }
  return players.length;
}

let hlsModule = null;
function loadHls() {
  hlsModule ||= import("./vendor/hls.mjs").then((m) => m.default);
  return hlsModule;
}

/**
 * Point a <video> at a source, attaching hls.js when it is an HLS playlist.
 * onFatal runs when the stream cannot be played at all; hls.js reports that
 * itself, not through the element's error event.
 */
export async function attachVideoSource(video, src, onFatal) {
  if (!video || !src) return;
  if (!isHlsUrl(src) || video.canPlayType("application/vnd.apple.mpegurl")) {
    video.src = src;
    return;
  }
  try {
    const Hls = await loadHls();
    if (!video.isConnected) return;
    if (!Hls.isSupported()) {
      video.src = src;
      return;
    }
    const hls = new Hls({ capLevelToPlayerSize: true });
    if (onFatal) hls.on(Hls.Events.ERROR, (_event, data) => { if (data.fatal) onFatal(); });
    hls.loadSource(src);
    hls.attachMedia(video);
    streams.set(video, hls);
    if (suspended.has(video)) suspendPreview(video);
  } catch {
    if (video.isConnected) video.src = src;
  }
}

/** Upgrade every `<video data-hls-src>` under a root, for views rendered as HTML strings. */
export function upgradeHlsVideos(root) {
  root?.querySelectorAll?.("video[data-hls-src]").forEach((video) => {
    const src = video.getAttribute("data-hls-src");
    video.removeAttribute("data-hls-src");
    void attachVideoSource(video, src);
  });
}
