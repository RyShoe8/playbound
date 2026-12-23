import { navIconSvg } from "./navIcons.js";
import { attachVideoSource, releaseTrailer } from './hlsVideo.js';

const ICONS = {
  external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  previous: '<path d="m15 18-6-6 6-6"/>',
  next: '<path d="m9 18 6-6-6-6"/>',
  play: '<path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"/>',
  maximize: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
  minimize: '<path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/>',
  sound: '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>',
  muted: '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/>',
};

function icon(name, fill = 'none') {
  return `<svg viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
}

/** The provider's player URL for someone who just pressed Play. */
export function playingEmbedUrl(embedUrl) {
  const url = new URL(embedUrl);
  url.searchParams.set('autoplay', '1');
  url.searchParams.set('playsinline', '1');
  if (url.hostname.includes('youtube')) url.searchParams.set('rel', '0');
  return url.toString();
}

/** Everything the panel shows, trailers first, each with the stills that can stand in for it. */
export function heroMediaItems(detail, classifyVideo, playableVideo) {
  const shots = (detail.screenshots || []).filter(Boolean);
  const cover = detail.coverImage;
  const videos = (detail.videos || []).filter(playableVideo).map((url, position) => {
    const media = classifyVideo(url);
    const id = media.kind === 'youtube' ? new URL(media.embedUrl).pathname.split('/').at(-1) : '';
    return {
      type: 'video', ...media,
      label: `Video ${position + 1}`, tag: String(position + 1),
      stills: [shots[position % (shots.length || 1)], id && `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, cover].filter(Boolean),
    };
  });
  const images = shots.map((src, position) => ({
    type: 'image', src, label: `Screenshot ${position + 1}`, tag: `Photo ${position + 1}`, stills: [src],
  }));
  if (!videos.length && !images.length && cover) images.push({ type: 'image', src: cover, label: 'Artwork', tag: '', stills: [cover] });
  return [...videos, ...images];
}

/** An image that steps down its list when a file is gone. */
function still(sources, alt, { onMissing, lazy = false } = {}) {
  const image = document.createElement('img');
  if (lazy) image.loading = 'lazy';
  image.alt = alt;
  image.draggable = false;
  let attempt = 0;
  image.addEventListener('error', () => {
    attempt += 1;
    if (sources[attempt]) image.src = sources[attempt];
    else { image.remove(); onMissing?.(); }
  });
  image.src = sources[0];
  return image;
}

function barButton(label, content) {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.innerHTML = content;
  return button;
}

/*
 * The game page media panel: a stage, one row of controls and a strip of
 * thumbnails. The website builds the same markup in GameHeroMedia.tsx and both
 * use the classes in gameMedia.css.
 *
 * Nothing plays until the player asks, so opening a game never starts a video
 * stream beside a running game. The stage has a fixed shape: switching media
 * never moves the game's native action buttons.
 */
export function mountHeroMedia(container, detail, classifyVideo, playableVideo, thumbnail = src => src) {
  const hero = container.querySelector('.detail-hero');
  if (!hero || hero.querySelector('.game-media')) return;
  const icons = {overview:"games",editions:"editions",mods:"mods",controls:"controllers",install:"installed",achievements:"favorites",servers:"servers",discussion:"friends",reviews:"feedback",guides:"library",news:"events",media:"collections"};
  for (const tab of container.querySelectorAll(".detail-tabs .detail-tab[data-tab]")) {
    const icon=icons[tab.dataset.tab];
    if (icon && !tab.querySelector("svg")) tab.insertAdjacentHTML("afterbegin",navIconSvg(icon,"pb-section-icon"));
    tab.setAttribute("aria-pressed",String(tab.classList.contains("active")));
    tab.addEventListener("click",()=>queueMicrotask(()=>{
      for (const sibling of tab.parentElement?.querySelectorAll(".detail-tab") || []) {
        sibling.setAttribute("aria-pressed",String(sibling.classList.contains("active")));
      }
    }));
  }
  const media = heroMediaItems(detail, classifyVideo, playableVideo);
  const title = detail.title || detail.editionName || 'Game';
  const noMedia = () => {
    if (!stage.querySelector('img,video,iframe')) stage.insertAdjacentHTML('afterbegin', navIconSvg('games', 'pb-no-media'));
  };
  let current = 0;
  let muted = false;

  const panel = document.createElement('div');
  panel.className = 'game-media';
  panel.tabIndex = -1;
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-roledescription', 'carousel');
  panel.setAttribute('aria-label', `${title} media`);
  const stage = document.createElement('div');
  stage.className = 'game-media-stage';
  if (detail.coverImage) stage.style.backgroundImage = `url(${JSON.stringify(detail.coverImage)})`;
  const bar = document.createElement('div');
  bar.className = 'game-media-bar';
  const strip = document.createElement('div');
  strip.className = 'game-media-strip';
  strip.setAttribute('role', 'group');
  strip.setAttribute('aria-label', 'Videos and screenshots');

  const previous = barButton('Previous media', icon('previous'));
  const next = barButton('Next media', icon('next'));
  const count = document.createElement('span');
  count.className = 'game-media-count';
  count.setAttribute('aria-live', 'polite');
  const sound = barButton('Turn video sound off', '');
  sound.className = 'game-media-sound';
  // For videos that cannot be embedded, and networks that block the player.
  const provider = barButton('', '');
  provider.addEventListener('click', () => window.playbound?.openExternal(media[current].src));
  const fullscreen = barButton('Full screen', icon('maximize'));
  bar.append(...(media.length > 1 ? [previous] : []), count, sound, provider, fullscreen, ...(media.length > 1 ? [next] : []));

  const clearStage = () => {
    const video = stage.querySelector('video');
    if (video) releaseTrailer(video);
    stage.replaceChildren();
    sound.hidden = true;
    provider.hidden = true;
  };

  const showSound = () => {
    sound.setAttribute('aria-label', muted ? 'Turn video sound on' : 'Turn video sound off');
    sound.innerHTML = `${icon(muted ? 'muted' : 'sound')}<span>${muted ? 'Sound off' : 'Sound on'}</span>`;
  };

  const showStill = () => {
    clearStage();
    const item = media[current];
    if (!item) { noMedia(); return; }
    if (item.stills.length) stage.append(still(item.stills, item.type === 'image' ? `${title} ${item.label.toLowerCase()}` : '', { onMissing: noMedia }));
    else if (!detail.coverImage) noMedia();
    if (item.type !== 'video') return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'game-media-play';
    button.innerHTML = `<span>${icon('play')} Play video</span>`;
    button.addEventListener('click', play);
    stage.append(button);
  };

  const showFailure = () => {
    clearStage();
    const item = media[current];
    if (item.stills.length) stage.append(still(item.stills, ''));
    const message = document.createElement('div');
    message.className = 'game-media-message';
    message.setAttribute('role', 'alert');
    message.innerHTML = '<p>This video could not be played.</p>';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Try again';
    retry.addEventListener('click', play);
    message.append(retry);
    stage.append(message);
  };

  function play() {
    clearStage();
    const item = media[current];
    // The Play button is gone; keep keyboard focus in the panel.
    panel.focus({ preventScroll: true });
    if (item.embedUrl) {
      const frame = document.createElement('iframe');
      frame.title = `${title} trailer`;
      frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
      frame.allowFullscreen = true;
      frame.dataset.ready = 'false';
      frame.addEventListener('load', () => { frame.dataset.ready = 'true'; });
      frame.src = playingEmbedUrl(item.embedUrl);
      // The still stays underneath until the provider's page is there.
      if (item.stills.length) stage.append(still(item.stills, ''));
      stage.append(frame);
      const name = item.kind === 'youtube' ? 'YouTube' : 'Vimeo';
      provider.innerHTML = `${icon('external')} ${name}`;
      provider.setAttribute('aria-label', `Watch on ${name}`);
      provider.hidden = false;
      return;
    }
    const video = document.createElement('video');
    const live = () => stage.contains(video);
    video.controls = true;
    video.autoplay = true;
    video.muted = muted;
    video.playsInline = true;
    video.preload = 'metadata';
    video.setAttribute('aria-label', `${title} trailer`);
    if (item.stills[0]) video.poster = item.stills[0];
    video.addEventListener('volumechange', () => {
      if (!live()) return;
      muted = video.muted || video.volume === 0;
      showSound();
    });
    video.addEventListener('ended', () => { if (live()) showStill(); });
    // Releasing the player clears its source, which also reports an error.
    video.addEventListener('error', () => { if (live() && video.getAttribute('src')) showFailure(); });
    stage.append(video);
    showSound();
    sound.hidden = false;
    void attachVideoSource(video, item.src, () => { if (live()) showFailure(); });
  }

  const show = index => {
    current = (index + media.length) % (media.length || 1);
    showStill();
    const item = media[current];
    if (!item) return;
    const kind = media.filter(entry => entry.type === item.type);
    count.textContent = item.label === 'Artwork' ? item.label : `${item.label} / ${kind.length}`;
    [...strip.children].forEach((button, position) => button.setAttribute('aria-pressed', String(position === current)));
    const thumb = strip.children[current];
    if (thumb && strip.isConnected) {
      // Scrolls the strip alone. scrollIntoView would move the page as well.
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      strip.scrollTo({ left: thumb.offsetLeft - (strip.clientWidth - thumb.offsetWidth) / 2, behavior: reduced ? 'auto' : 'smooth' });
    }
  };
  const step = delta => {
    show(current + delta);
    // Have the following screenshot ready, so stepping through is instant.
    const following = media[(current + 1) % media.length];
    if (following?.type === 'image') new Image().src = following.src;
  };

  media.forEach((item, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', item.label);
    if (item.stills.length) {
      // The small copy first; the original only if the site cannot resize it.
      const sources = [...new Set(item.stills.flatMap(src => [thumbnail(src), src]))];
      button.append(still(sources, '', { lazy: true }));
    }
    const tag = document.createElement('span');
    tag.setAttribute('aria-hidden', 'true');
    if (item.type === 'video') tag.innerHTML = icon('play', 'currentColor');
    tag.append(item.tag);
    button.append(tag);
    button.addEventListener('click', () => show(index));
    strip.append(button);
  });

  previous.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  sound.addEventListener('click', () => {
    const video = stage.querySelector('video');
    if (!video) return;
    if (muted && video.volume === 0) video.volume = 1;
    video.muted = !muted;
  });
  fullscreen.addEventListener('click', () => {
    const change = document.fullscreenElement === panel ? document.exitFullscreen() : panel.requestFullscreen();
    void change.catch(() => {});
  });
  panel.addEventListener('fullscreenchange', () => {
    const active = document.fullscreenElement === panel;
    fullscreen.setAttribute('aria-label', active ? 'Exit full screen' : 'Full screen');
    fullscreen.innerHTML = icon(active ? 'minimize' : 'maximize');
  });
  panel.addEventListener('keydown', event => {
    // The player's own arrow keys seek; leave them alone.
    if (media.length < 2 || event.target.tagName === 'VIDEO') return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    step(event.key === 'ArrowLeft' ? -1 : 1);
  });

  panel.append(stage);
  if (media.length) panel.append(bar);
  if (media.length > 1) panel.append(strip);
  hero.prepend(panel);
  hero.style.backgroundImage = 'none';
  show(0);
}
