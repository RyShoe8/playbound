import { attachVideoSource } from './hlsVideo.js';

export function autoplayEmbedUrl(item) {
  const url = new URL(item.embedUrl);
  url.searchParams.set('autoplay', '1');
  url.searchParams.set('loop', '1');
  url.searchParams.set('playsinline', '1');
  if (item.kind === 'youtube') {
    url.searchParams.set('mute', '1');
    url.searchParams.set('enablejsapi', '1');
    url.searchParams.set('playlist', url.pathname.split('/').filter(Boolean).at(-1) || '');
  } else {
    url.searchParams.set('muted', '1');
  }
  return url.toString();
}

function soundButton() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'site-media-sound';
  button.setAttribute('aria-pressed', 'false');
  button.setAttribute('aria-label', 'Turn video sound on');
  button.textContent = 'Sound off';
  return button;
}

function updateSoundButton(button, muted) {
  button.setAttribute('aria-pressed', String(!muted));
  button.setAttribute('aria-label', muted ? 'Turn video sound on' : 'Turn video sound off');
  button.textContent = muted ? 'Sound off' : 'Sound on';
}

// Fixed-size stage: switching media never moves the game's native action buttons.
export function mountHeroMedia(container, detail, classifyVideo, playableVideo) {
  const hero = container.querySelector('.detail-hero');
  if (!hero || hero.querySelector('.site-hero-media')) return;
  const media = [
    ...(detail.videos || []).filter(playableVideo).map(url => ({ type: 'video', ...classifyVideo(url) })),
    ...(detail.screenshots || []).filter(Boolean).map(src => ({ type: 'image', src })),
  ];
  if (!media.length && detail.coverImage) media.push({ type: 'image', src: detail.coverImage });
  const gallery = document.createElement('div'); gallery.className = 'site-hero-media';
  const stage = document.createElement('div'); stage.className = 'site-media-stage';
  const tabs = document.createElement('div'); tabs.className = 'site-media-picker'; tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', 'Game media');

  const show = index => {
    const previousVideo = stage.querySelector('video');
    if (previousVideo) {
      previousVideo.pause();
      previousVideo.removeAttribute('src');
      previousVideo.load();
    }
    stage.replaceChildren();
    const item = media[index];
    if (!item) { stage.textContent = detail.title || detail.editionName || 'Game'; return; }
    if (item.type === 'image') {
      const image = document.createElement('img');
      image.src = item.src;
      image.alt = `${detail.title || detail.editionName || 'Game'} artwork`;
      stage.append(image);
    } else if (item.embedUrl) {
      const iframe = document.createElement('iframe');
      const button = soundButton();
      button.disabled = true;
      iframe.src = autoplayEmbedUrl(item);
      iframe.title = `${detail.title || 'Game'} video`;
      iframe.allow = 'autoplay; encrypted-media; picture-in-picture';
      iframe.allowFullscreen = true;
      iframe.addEventListener('load', () => { button.disabled = false; });
      button.addEventListener('click', () => {
        if (button.disabled || !iframe.contentWindow) return;
        const nextMuted = button.getAttribute('aria-pressed') === 'true';
        if (item.kind === 'youtube') {
          iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: nextMuted ? 'mute' : 'unMute', args: [] }), 'https://www.youtube.com');
          iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: [] }), 'https://www.youtube.com');
        } else {
          iframe.contentWindow.postMessage(JSON.stringify({ method: 'setMuted', value: nextMuted }), 'https://player.vimeo.com');
          iframe.contentWindow.postMessage(JSON.stringify({ method: 'play' }), 'https://player.vimeo.com');
        }
        updateSoundButton(button, nextMuted);
      });
      stage.append(iframe, button);
    } else {
      const video = document.createElement('video');
      const button = soundButton();
      video.controls = true;
      video.autoplay = true;
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = 'metadata';
      video.addEventListener('volumechange', () => updateSoundButton(button, video.muted || video.volume === 0));
      button.addEventListener('click', () => {
        video.muted = !(video.muted || video.volume === 0);
        if (!video.muted && video.volume === 0) video.volume = 1;
        if (!video.muted && video.paused) void video.play().catch(() => {});
      });
      stage.append(video, button);
      void attachVideoSource(video, item.src);
    }
    [...tabs.children].forEach((button, position) => button.setAttribute('aria-pressed', String(position === index)));
  };
  media.forEach((item, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = item.type === 'video' ? `▶ Video ${index + 1}` : `Image ${index + 1}`;
    button.addEventListener('click', () => show(index));
    tabs.append(button);
  });
  gallery.append(stage); if (media.length > 1) gallery.append(tabs);
  hero.prepend(gallery); hero.style.backgroundImage = 'none'; show(0);
}
