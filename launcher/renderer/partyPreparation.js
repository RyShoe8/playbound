// The detail view may have been cached while this player was in a game.
// A local preparation always checks the plan again before opening a build.
export function preparationOnDevice(data, os) {
  const { game, event, preparation } = data ?? {};
  const target = preparation?.target;
  if (!target || !event?.id || !game?.slug || !["windows", "macos", "linux"].includes(os)) return null;
  const edition = ["__base__", "official", "default"].includes(event.editionSlug) ? null : event.editionSlug;
  if (
    target.eventId !== event.id ||
    target.eventStartsAt !== event.startsAt ||
    target.gameSlug !== game.slug ||
    target.gameSlug !== event.gameSlug ||
    (target.editionSlug || null) !== (edition || null)
  )
    return null;
  return preparation.platforms?.some((name) => name.toLowerCase().includes(os)) ? preparation : null;
}

export async function reviewPreparation(button, expected, { load, os, open, refresh }) {
  if (button.disabled) return;
  if (button.dataset.refreshPlan) return refresh();
  button.disabled = true;
  try {
    const data = await load();
    if (!button.isConnected || button.checkVisibility?.() === false) return;
    if (!data?.event) {
      button.textContent = "Couldn’t check plan · Retry";
      return;
    }
    const target = preparationOnDevice(data, os)?.target;
    if (
      !target ||
      target.eventId !== expected.eventId ||
      target.eventStartsAt !== expected.eventStartsAt ||
      target.gameSlug !== expected.gameSlug ||
      target.editionSlug !== expected.editionSlug
    ) {
      button.dataset.refreshPlan = "true";
      button.textContent = "Plan changed · Refresh event";
      return;
    }
    await open();
  } catch {
    button.textContent = "Retry setup";
  } finally {
    button.disabled = false;
  }
}
