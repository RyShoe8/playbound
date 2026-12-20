// Only look up images near the viewport. Expanded views can share the same
// pending read as the grid. A slow drive must not hold up the remote cover.
export function createSteamCoverLoader(read, { concurrency = 4, timeout = 800 } = {}) {
  const pending = new Map();
  const ready = new Set();
  const jobs = new WeakMap();
  let active = 0;
  let generation = 0;
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) ready.add(target);
      else ready.delete(target);
    }
    drain();
  }, { rootMargin: "400px" });

  function drain() {
    for (const img of ready) {
      if (active >= concurrency) break;
      ready.delete(img);
      observer.unobserve(img);
      const job = jobs.get(img);
      jobs.delete(img);
      if (!img.isConnected || !job || job.generation !== generation) continue;
      active++;
      load(img, job).finally(() => { active--; drain(); });
    }
  }

  async function load(img, job) {
    const { id, remote } = job;
    if (!pending.has(id)) {
      const request = Promise.resolve().then(() => read(id)).catch(() => null)
        .finally(() => pending.delete(id));
      pending.set(id, request);
    }
    let timer;
    const bytes = await Promise.race([
      pending.get(id),
      new Promise(resolve => { timer = setTimeout(resolve, timeout); }),
    ]);
    clearTimeout(timer);
    if (job.generation !== generation || !img.isConnected) return;
    if (!bytes?.length) return remote();
    const url = URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" }));
    const release = () => {
      URL.revokeObjectURL(url);
      img.onload = img.onerror = null;
    };
    img.loading = "eager";
    img.onload = release;
    img.onerror = () => { release(); remote(); };
    img.src = url;
  }

  return {
    observe(img, id, remote) {
      jobs.set(img, { id, remote, generation });
      observer.observe(img);
    },
    reset() {
      generation++;
      observer.disconnect();
      ready.clear();
    },
  };
}
