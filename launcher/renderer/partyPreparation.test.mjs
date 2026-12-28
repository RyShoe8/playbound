import assert from "node:assert/strict";
import test from "node:test";
import { preparationOnDevice, reviewPreparation } from "./partyPreparation.js";

const expected = {
  eventId: "next",
  eventStartsAt: "2027-07-31T12:00:00.000Z",
  gameSlug: "test",
  editionSlug: "blue",
};
function detail(target = expected) {
  const { eventId: id, eventStartsAt: startsAt, gameSlug, editionSlug } = target;
  return {
    event: { id, startsAt, gameSlug, editionSlug },
    game: { slug: gameSlug },
    preparation: { platforms: ["Windows 11"], target },
  };
}

test("local preparation requires a matching device, event and edition", () => {
  const data = detail();
  assert.equal(preparationOnDevice(data, "windows"), data.preparation);
  assert.equal(preparationOnDevice(data, "macos"), null);
  assert.equal(preparationOnDevice(data, ""), null);
  const base = detail({ ...expected, editionSlug: undefined });
  base.event.editionSlug = "official";
  assert.equal(preparationOnDevice(base, "windows"), base.preparation);
  data.event.editionSlug = "green";
  assert.equal(preparationOnDevice(data, "windows"), null);
});

test("offline review retries only while the player is still on this event", async () => {
  const button = { isConnected: true, dataset: {} };
  let opened = 0;
  const actions = { os: "windows", open: () => opened++, load: async () => null };
  await reviewPreparation(button, expected, actions);
  assert.match(button.textContent, /Retry/);
  assert.equal(opened, 0);
  actions.load = async () => detail();
  await reviewPreparation(button, expected, actions);
  assert.equal(opened, 1);
  button.checkVisibility = () => false;
  await reviewPreparation(button, expected, actions);
  assert.equal(opened, 1);
  button.checkVisibility = () => true;
  button.isConnected = false;
  await reviewPreparation(button, expected, actions);
  assert.equal(opened, 1);
});

test("a changed event, edition, RSVP, device or start time refreshes before setup", async () => {
  for (const data of [
    detail({ ...expected, eventId: "other" }),
    detail({ ...expected, editionSlug: "green" }),
    detail({ ...expected, gameSlug: "other" }),
    detail({ ...expected, eventStartsAt: "later" }),
    { ...detail(), preparation: null },
    { ...detail(), preparation: { target: expected, platforms: ["Linux"] } },
  ]) {
    let refreshed = 0;
    const button = { isConnected: true, dataset: {} };
    const actions = {
      os: "windows",
      load: async () => data,
      open: () => assert.fail("opened a stale game"),
      refresh: () => refreshed++,
    };
    await reviewPreparation(button, expected, actions);
    assert.match(button.textContent, /Refresh event/);
    await reviewPreparation(button, expected, actions);
    assert.equal(refreshed, 1);
  }
});
