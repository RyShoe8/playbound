import { describe, expect, it } from "vitest";
import { describeDays, describeTask } from "../../../public/library-owned/schedulePanel.mjs";
import { dueOccurrence, legacyTask, nextRun, parseSchedule, sameRun, type ScheduleTask } from "./schedulePolicy";

const EVERY = [0, 1, 2, 3, 4, 5, 6];
const task = (over: Partial<ScheduleTask> = {}): ScheduleTask => ({ id: "", enabled: true, action: "restart", hour: 4, minute: 0, days: EVERY, whenBusy: "wait", message: "", ...over });
const at = (iso: string) => new Date(iso);

describe("schedule times", () => {
  it("runs at the owner's local time, summer and winter", () => {
    expect(nextRun(task(), "America/Chicago", at("2026-01-10T00:00:00Z"))).toBe("2026-01-10T10:00:00.000Z");
    expect(nextRun(task(), "America/Chicago", at("2026-07-10T00:00:00Z"))).toBe("2026-07-10T09:00:00.000Z");
    expect(nextRun(task({ hour: 9, minute: 30 }), "Asia/Kolkata", at("2026-07-10T00:00:00Z"))).toBe("2026-07-10T04:00:00.000Z");
  });
  it("uses the local weekday, not the UTC one", () => {
    // 8 PM Friday in Chicago is already Saturday in UTC.
    const friday = task({ hour: 20, days: [5] });
    expect(nextRun(friday, "America/Chicago", at("2026-01-08T12:00:00Z"))).toBe("2026-01-10T02:00:00.000Z");
    expect(dueOccurrence(friday, "America/Chicago", at("2026-01-10T02:10:00Z"))?.key).toBe("2026-01-09");
  });
  it("still runs on the day the clocks skip its hour, once", () => {
    const two = task({ hour: 2, minute: 30 });
    const run = dueOccurrence(two, "America/Chicago", at("2026-03-08T08:35:00Z"));
    expect(run).toMatchObject({ key: "2026-03-08", start: at("2026-03-08T08:30:00Z") });
    expect(dueOccurrence({ ...two, lastKey: "2026-03-08" }, "America/Chicago", at("2026-03-08T09:00:00Z"))).toBeNull();
  });
  it("runs once on the day an hour repeats", () => {
    const one = task({ hour: 1, minute: 30 });
    expect(dueOccurrence(one, "America/Chicago", at("2026-11-01T07:40:00Z"))?.key).toBe("2026-11-01");
    expect(dueOccurrence({ ...one, lastKey: "2026-11-01" }, "America/Chicago", at("2026-11-01T08:10:00Z"))).toBeNull();
  });
  it("is due for three hours, across midnight, then waits for its next day", () => {
    const late = task({ hour: 23, minute: 45 });
    expect(dueOccurrence(late, "UTC", at("2026-05-02T00:30:00Z"))?.key).toBe("2026-05-01");
    expect(dueOccurrence(late, "UTC", at("2026-05-02T02:45:00Z"))).toBeNull();
    expect(dueOccurrence(late, "UTC", at("2026-05-01T23:44:00Z"))).toBeNull();
  });
  it("does not run straight away when saved just after its time", () => {
    const now = at("2026-05-01T04:20:00Z");
    expect(dueOccurrence({ ...task(), changedAt: at("2026-05-01T04:10:00Z") }, "UTC", now)).toBeNull();
    expect(dueOccurrence({ ...task(), changedAt: at("2026-05-01T03:50:00Z") }, "UTC", now)).not.toBeNull();
    expect(dueOccurrence({ ...task(), enabled: false }, "UTC", now)).toBeNull();
  });
});

describe("saved schedules", () => {
  const parse = (...tasks: unknown[]) => parseSchedule({ timeZone: "America/Chicago", tasks });
  it("accepts good tasks and tidies them", () => {
    expect(parse({ ...task({ days: [5, 1] }), message: "ignored" })).toEqual({ timeZone: "America/Chicago", tasks: [task({ days: [1, 5] })] });
  });
  it("cannot smuggle a second console command into a message", () => {
    const saved = parse(task({ action: "message", message: 'hi"; quit\nrcon_password x\\' }));
    expect("tasks" in saved && saved.tasks[0].message).toBe("hi quit rcon_password x");
  });
  it.each([
    [{ action: "console" }], [{ hour: 24 }], [{ minute: 10 }], [{ days: [] }], [{ days: [1, 1] }], [{ days: [7] }],
    [{ enabled: "yes" }], [{ action: "message", message: " " }], [{ action: "message", message: "x".repeat(141) }],
  ])("refuses %j", (bad) => {
    expect(parse({ ...task(), ...bad })).toHaveProperty("error");
  });
  it("refuses unknown time zones, too many tasks and repeated ids", () => {
    expect(parseSchedule({ timeZone: "Mars/Olympus", tasks: [] })).toHaveProperty("error");
    expect(parse(...Array(13).fill(task()))).toHaveProperty("error");
    const id = "0123456789abcdef01234567";
    expect(parse(task({ id }), task({ id }))).toHaveProperty("error");
  });
  it("shows the old weekly window as a task", () => {
    expect(legacyTask({ enabled: true, hourUTC: 7, daysUTC: [1] })).toEqual(task({ hour: 7, days: [1] }));
    expect(legacyTask({ enabled: false, hourUTC: 7 })).toBeNull();
    expect(sameRun(task(), task({ message: "x" }))).toBe(true);
    expect(sameRun(task(), task({ hour: 5 }))).toBe(false);
  });
});

describe("schedule wording", () => {
  it("names common day sets", () => {
    expect([describeDays(EVERY), describeDays([1, 2, 3, 4, 5]), describeDays([0, 6]), describeDays([1, 3])]).toEqual(["Every day", "Weekdays", "Weekends", "Mon, Wed"]);
    expect(describeTask(task())).toMatch(/^Restart the server · Every day at 4:00/);
  });
});
