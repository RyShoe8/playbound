import { navIconSvg } from "./navIcons.js";
import { uiIcon } from "./uiIcons.js";
import { attachVideoSource, releaseTrailer } from './hlsVideo.js';

/** The provider's player URL for the hero: plays by itself, muted, and loops. */
export function autoplayEmbedUrl(embedUrl) {
  const url = new URL(embedUrl);
  url.searchParams.set('autoplay', '1');
  url.searchParams.set('loop', '1');
  url.searchParams.set('playsinline', '1');
  if (url.hostname.includes('youtube')) {
    url.searchParams.set('mute', '1');
    url.searchParams.set('rel', '0');
    // YouTube loops a single video only when it is also named as the playlist.
    url.searchParams.set('playlist', url.pathname.split('/').filter(Boolean).at(-1) || '');
  } else {
    url.searchParams.set('muted', '1');
  }
  return url.toString();
}

/** Everything the panel shows, trailers first, each with the stills that can stand in for it. */
export function heroMediaItems(detail, classifyVideo, playableVideo) {
  const shots = (detail.screenshots || []).filter(Boolean);
  const cover = detail.coverImage;
  const wide = detail.linkedArt?.wide;
  const videos = (detail.videos || []).filter(playableVideo).map((url, position) => {
    const media = classifyVideo(url);
    const id = media.kind === 'youtube' ? new URL(media.embedUrl).pathname.split('/').at(-1) : '';
    return {
      type: 'video', ...media,
      label: `Video ${position + 1}`, tag: String(position + 1),
      stills: [position === 0 && wide, shots[position % (shots.length || 1)], id && `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, cover].filter(Boolean),
    };
  });
  const images = shots.map((src, position) => ({
    type: 'image', src, label: `Screenshot ${position + 1}`, tag: `Photo ${position + 1}`, stills: wide && cover && cover !== src ? [src,cover] : [src],
  }));
  const arcade = detail.linkedArt?.arcade;
  const showcase = detail.linkedArt?.showcase;
  const artwork = showcase?.landscape || showcase?.image || arcade?.screenshot || wide || detail.linkedArt?.logo;
  const mark = showcase ? showcase.wordmark || detail.linkedArt.logo
    : arcade?.logo || (detail.linkedArt?.scene && wide && detail.linkedArt.logo);
  if (artwork && (mark || (!videos.length && !shots.includes(artwork)))) {
    images.unshift({ type: 'image', src: artwork, label: 'Artwork', tag: 'Art',
      ...(mark && { mark }), ...(arcade && { arcade: true }), stills: [artwork, arcade ? wide : shots.find(src => src !== artwork), cover].filter(Boolean) });
  }
  if (!videos.length && !images.length && cover) images.push({ type: 'image', src: cover, label: 'Artwork', tag: '', stills: [cover] });
  return [...videos, ...images];
}

/** An image that steps down its list when a file is gone. */
function still(sources, alt, { onMissing, lazy = false, logo, arcade } = {}) {
  const image = document.createElement('img');
  if (lazy) image.loading = 'lazy';
  if (arcade) image.classList.add('game-media-arcade');
  image.alt = alt;
  image.draggable = false;
  let attempt = 0;
  image.addEventListener('error', () => {
    if (logo) image.removeAttribute("style");
    if (arcade && sources[attempt + 1] !== arcade) image.classList.remove('game-media-arcade');
    attempt += 1;
    if (sources[attempt]) image.src = sources[attempt];
    else { image.remove(); onMissing?.(); }
  });
  if (logo && sources[0] === logo) Object.assign(image.style,{objectFit:"scale-down",background:"#0b1729"});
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
 * A trailer starts by itself, always with the sound off, and loops until the
 * player moves on. The stage has a fixed shape: switching media never moves the
 * game's native action buttons.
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
      for (const sibling of tab.closest(".detail-tabs")?.querySelectorAll(".detail-tab[data-tab]") || []) {
        sibling.setAttribute("aria-pressed",String(sibling.classList.contains("active")));
      }
    }));
  }
  const media = heroMediaItems(detail, classifyVideo, playableVideo);
  const title = detail.title || detail.editionName || 'Game';
  const noMedia = () => {
    if (!stage.querySelector(':scope > :is(img,video,iframe)')) stage.insertAdjacentHTML('afterbegin', navIconSvg('games', 'pb-no-media'));
  };
  let current = 0;
  let muted = true;

  const panel = document.createElement('div');
  panel.className = 'game-media';
  panel.tabIndex = -1;
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-roledescription', 'carousel');
  panel.setAttribute('aria-label', `${title} media`);
  const stage = document.createElement('div');
  stage.className = 'game-media-stage';
  if (detail.linkedArt?.logoBackdrop === 'light') stage.dataset.logoBackdrop = 'light';
  if (detail.coverImage && !detail.linkedArt?.wide && !detail.linkedArt?.logo) stage.style.backgroundImage = `url(${JSON.stringify(detail.coverImage)})`;
  const bar = document.createElement('div');
  bar.className = 'game-media-bar';
  const strip = document.createElement('div');
  strip.className = 'game-media-strip';
  strip.setAttribute('role', 'group');
  strip.setAttribute('aria-label', 'Videos and screenshots');

  const previous = barButton('Previous media', uiIcon('chevronLeft'));
  const next = barButton('Next media', uiIcon('chevronRight'));
  const count = document.createElement('span');
  count.className = 'game-media-count';
  count.setAttribute('aria-live', 'polite');
  const sound = barButton('Turn video sound off', '');
  sound.className = 'game-media-sound';
  // For videos that cannot be embedded, and networks that block the player.
  const provider = barButton('', '');
  provider.addEventListener('click', () => window.playbound?.openExternal(media[current].src));
  const fullscreen = barButton('Full screen', uiIcon('maximize'));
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
    sound.innerHTML = `${uiIcon(muted ? 'volumeOff' : 'volume')}<span>${muted ? 'Sound off' : 'Sound on'}</span>`;
  };

  const showStill = () => {
    clearStage();
    const item = media[current];
    if (!item) { noMedia(); return; }
    if (!item.stills.length) { if (!detail.coverImage) noMedia(); return; }
    const image = still(item.stills, item.type === 'image' ? `${title} ${item.label.toLowerCase()}` : '', { onMissing: noMedia, logo: detail.linkedArt?.logo, arcade: item.arcade && item.src });
    stage.append(image);
    const scene = detail.linkedArt?.showcase;
    if (item.type === 'image' && item.src === scene?.image && (scene?.reference || scene?.source)) {
      const credit = document.createElement(scene.reference ? 'span' : 'a');
      credit.className = 'game-media-source';
      credit.textContent = scene.reference ? 'Base game preview'
        : (scene.author ? 'YouTube · ' + scene.author : 'Image source') + ' ↗';
      if (!scene.reference && scene.source.startsWith('https://')) {
        credit.href = scene.source;
        credit.addEventListener('click', event => {
          event.preventDefault();
          window.playbound?.openExternal(scene.source);
        });
      }
      image.addEventListener('error', () => credit.remove(), { once: true });
      stage.append(credit);
    }
    if (item.mark) {
      const layer = document.createElement('span');
      layer.className = 'game-media-mark';
      layer.setAttribute('aria-hidden', 'true');
      layer.append(still([item.mark], '', { onMissing: () => layer.remove() }));
      image.addEventListener('error', () => layer.remove(), { once: true });
      stage.append(layer);
    }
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
    // Every trailer begins the same way: muted.
    muted = true;
    if (item.embedUrl) {
      const frame = document.createElement('iframe');
      frame.title = `${title} trailer`;
      frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
      frame.allowFullscreen = true;
      frame.dataset.ready = 'false';
      frame.addEventListener('load', () => { frame.dataset.ready = 'true'; });
      frame.src = autoplayEmbedUrl(item.embedUrl);
      // The still stays underneath until the provider's page is there.
      if (item.stills.length) stage.append(still(item.stills, ''));
      stage.append(frame);
      const name = item.kind === 'youtube' ? 'YouTube' : 'Vimeo';
      provider.innerHTML = `${uiIcon('externalLink')} ${name}`;
      provider.setAttribute('aria-label', `Watch on ${name}`);
      provider.hidden = false;
      return;
    }
    const video = document.createElement('video');
    const live = () => stage.contains(video);
    video.controls = true;
    video.autoplay = true;
    video.loop = true;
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
    // Releasing the player clears its source, which also reports an error.
    video.addEventListener('error', () => { if (live() && video.getAttribute('src')) showFailure(); });
    stage.append(video);
    showSound();
    sound.hidden = false;
    void attachVideoSource(video, item.src, () => { if (live()) showFailure(); });
  }

  const canPreview = () => !document.hidden && !document.documentElement.hasAttribute("data-party-voice") &&
    !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches && !navigator.connection?.saveData;
  function offerPlayback(){
    showStill();
    const message=document.createElement("div");
    message.className="game-media-message";
    const playButton=document.createElement("button");
    playButton.type="button";
    playButton.textContent="Play trailer";
    playButton.addEventListener("click",play);
    message.append(playButton);
    stage.append(message);
  }
  const show = index => {
    current = (index + media.length) % (media.length || 1);
    if (media[current]?.type === 'video') { if(canPreview()) play(); else offerPlayback(); }
    else showStill();
    const item = media[current];
    if (!item) return;
    const kind = media.filter(entry => entry.type === item.type && entry.label !== 'Artwork');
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
    if (canPreview() && following?.type === 'image') new Image().src = following.src;
  };

  media.forEach((item, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', item.label);
    if (item.stills.length) {
      // The small copy first; the original only if the site cannot resize it.
      const sources = [...new Set(item.stills.flatMap(src => [thumbnail(src), src]))];
      button.append(still(sources, '', { lazy: true, logo: detail.linkedArt?.logo, arcade: item.arcade && item.src }));
    }
    const tag = document.createElement('span');
    tag.setAttribute('aria-hidden', 'true');
    if (item.type === 'video') tag.innerHTML = uiIcon('play');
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
    fullscreen.innerHTML = uiIcon(active ? 'minimize' : 'maximize');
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
  const pausePreview = () => {
    if (!panel.isConnected) return;
    if (media[current]?.type==="video" && !canPreview()) offerPlayback();
  };
  const observer=new MutationObserver(()=>{
    if (panel.isConnected) return;
    observer.disconnect();
    window.removeEventListener("pb-voice-change",pausePreview);
    document.removeEventListener("visibilitychange",pausePreview);
  });
  observer.observe(container,{childList:true,subtree:true});
  window.addEventListener("pb-voice-change",pausePreview);
  document.addEventListener("visibilitychange",pausePreview);
  show(0);
}
