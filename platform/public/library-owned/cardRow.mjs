// Shared by the web and Electron. Build pages from the actual card edges,
// so mixed widths, partial cards and gaps all land on a card boundary.
export function pageTarget(cards, width, position, limit, direction) {
  let start = 0;
  for (const card of cards) {
    if (card.left <= start || card.left + card.width <= start + width + 1) continue;
    const boundary = Math.min(card.left, limit);
    if (direction > 0 && boundary > position + 1) return boundary;
    if (direction < 0 && boundary >= position - 1) return start;
    start = boundary;
  }
  return direction > 0 ? limit : start;
}

export function connectCardRow(track, controls) {
  const [back, next] = controls.querySelectorAll("button");
  function measure() {
    const limit = track.scrollWidth - track.clientWidth;
    const overflow = limit > 1 && track.clientWidth > 0;
    const atStart = !overflow || track.scrollLeft <= 1;
    const atEnd = !overflow || track.scrollLeft >= limit - 1;
    const tabIndex = overflow ? 0 : -1;
    if (controls.hidden !== !overflow) controls.hidden = !overflow;
    if (back.disabled !== atStart) back.disabled = atStart;
    if (next.disabled !== atEnd) next.disabled = atEnd;
    if (track.tabIndex !== tabIndex) track.tabIndex = tabIndex;
  }
  function move(direction) {
    const children = Array.from(track.children).filter(child => child.offsetWidth > 0);
    if (!children.length) return;
    const style = getComputedStyle(track);
    const width = track.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const origin = children[0].offsetLeft;
    const cards = children.map(child => ({ left: child.offsetLeft - origin, width: child.offsetWidth }));
    const left = pageTarget(cards, width, track.scrollLeft, track.scrollWidth - track.clientWidth, direction);
    track.scrollTo({ left, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  function onKey(event) {
    // Leave card links, form fields and gamepad focus navigation alone.
    if (event.target !== track || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    move(event.key === "ArrowLeft" ? -1 : 1);
  }
  const previous = () => move(-1);
  const following = () => move(1);
  back.addEventListener("click", previous);
  next.addEventListener("click", following);
  track.addEventListener("keydown", onKey);
  track.addEventListener("scroll", measure, { passive: true });
  track.setAttribute("data-card-row", "");
  const resize = new ResizeObserver(measure);
  function observeCards() {
    resize.disconnect();
    resize.observe(track);
    if (track.firstElementChild) resize.observe(track.firstElementChild);
    measure();
  }
  const cards = new MutationObserver(observeCards);
  cards.observe(track, { childList: true });
  observeCards();
  return () => {
    resize.disconnect();
    cards.disconnect();
    track.removeEventListener("scroll", measure);
    track.removeEventListener("keydown", onKey);
    back.removeEventListener("click", previous);
    next.removeEventListener("click", following);
    track.removeAttribute("data-card-row");
    track.removeAttribute("tabindex");
  };
}
