import { expect, it } from "vitest";
import { awards, community, DAY, HOUR, personal, popularHour } from "./stats";

it("counts distinct overlapping identities, respects pauses and excludes touching endpoints", () => {
  const a = { at: 100, duration: 80, elapsed: 100, breaks: [[40, 60] as [number, number]], player: "a" };
  const b = { at: 60, duration: 20, player: "b" };
  expect(community([a, a, b], 0)).toMatchObject({ peak: 1, average: 60 });
  expect(community([a, a, b, { ...b, at: 61 }], 0).peak).toBe(2);
  expect(community([], 0)).toMatchObject({ peak: null, average: null });
});

it("converts historical starts with DST and fractional offsets, suppresses ties", () => {
  const winter = Date.UTC(2026, 0, 5, 12, 45),
    summer = Date.UTC(2026, 6, 5, 11, 45);
  expect(
    popularHour(
      [
        [winter, 1],
        [summer, 1],
      ],
      "America/New_York",
    ),
  ).toBe(7);
  expect(popularHour([[winter, 1]], "Asia/Kathmandu")).toBe(18);
  expect(
    popularHour(
      [
        [winter, 1],
        [summer, 1],
      ],
      "UTC",
    ),
  ).toBeNull();
});

it("keeps the best streak after a gap, deduplicates days and matches starts by ID", () => {
  const starts = [1, 2, 2, 3].map((day, i) => ({
    at: day * DAY - HOUR,
    offset: 60,
    id: String(i),
    edition: "official",
  }));
  const p = personal(starts, [{ id: "1", at: 2 * DAY, duration: HOUR }], 5, 0);
  expect(p).toMatchObject({
    best: 3,
    streak: 0,
    days: 3,
    sessions: 4,
    night: true,
    total: HOUR,
    triedEdition: false,
  });
  expect(personal(starts, [], 4, 0).streak).toBe(3);
  expect(personal([{ at: DAY }], [], 1, 0).night).toBe(false);
  expect(
    awards(p, 24, false)
      .filter((b) => b.unlocked)
      .map((b) => b.name),
  ).toEqual(["Newb", "Still a Newb", "Streak", "Night Owl", "Partier"]);
  expect(
    awards({ ...p, total: 500 * HOUR, triedEdition: true }, 250, true).filter((b) => b.unlocked),
  ).toHaveLength(16);
  expect(awards(null, 0, false).some((b) => b.unlocked)).toBe(false);
});

it("counts midnight play but never credits a night slept through", () => {
  const starts = [{ id: "x", at: DAY - HOUR, offset: 0 }];
  const end = { id: "x", at: DAY + HOUR, duration: 2 * HOUR, offset: 0 };
  expect(personal(starts, [end], 1, 0)).toMatchObject({ days: 2, night: true, streak: 2 });
  const afterSleep = {
    ...end,
    at: DAY + 7 * HOUR,
    elapsed: 8 * HOUR,
    breaks: [[HOUR, 7 * HOUR] as [number, number]],
  };
  expect(personal(starts, [afterSleep], 1, 0).night).toBe(false);
});
