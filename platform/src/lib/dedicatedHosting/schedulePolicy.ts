/**
 * A server's schedule: up to twelve tasks, each at a time of day in the
 * owner's own time zone. Pure rules only; schedule.ts does the work.
 */
export const SCHEDULE_ACTIONS = ["restart", "world-backup", "configuration-backup", "message", "wipe"] as const;
export type ScheduleAction = (typeof SCHEDULE_ACTIONS)[number];
export const MAX_SCHEDULE_TASKS = 12;
export const MAX_MESSAGE_LENGTH = 140;
/** How long after its start time a task may still begin, for example while it waits for players to leave. */
export const TASK_WINDOW_MS = 3 * 3600_000;

export type ScheduleTask = {
  id: string;
  enabled: boolean;
  action: ScheduleAction;
  hour: number;
  minute: number;
  days: number[];
  /** What a restart, or a backup that needs one, does while people are playing. */
  whenBusy: "wait" | "warn";
  message: string;
};
export type ScheduleInput = { timeZone: string; tasks: ScheduleTask[] };

export function validTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !value || value.length > 64) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: value }); return true; } catch { return false; }
}

const formatters = new Map<string, Intl.DateTimeFormat>();
/** The wall-clock reading in a time zone, expressed as if it were UTC. */
function localClock(instant: number, timeZone: string): number {
  let format = formatters.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
    formatters.set(timeZone, format);
  }
  const part = Object.fromEntries(format.formatToParts(instant).map((p) => [p.type, Number(p.value)]));
  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second);
}

/** The instant a local time happens. A time skipped by daylight saving runs an hour later, not never. */
function instantOf(local: number, timeZone: string): number {
  let guess = local;
  for (let i = 0; i < 3; i++) guess += local - localClock(guess, timeZone);
  return localClock(guess, timeZone) === local ? guess : local - (localClock(local - 86400_000, timeZone) - (local - 86400_000));
}

function occurrence(task: Pick<ScheduleTask, "hour" | "minute" | "days">, timeZone: string, now: Date, offsetDays: number) {
  const today = new Date(localClock(now.getTime(), timeZone));
  const local = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + offsetDays, task.hour, task.minute);
  if (!task.days.includes(new Date(local).getUTCDay())) return null;
  return { key: new Date(local).toISOString().slice(0, 10), start: new Date(instantOf(local, timeZone)) };
}

type RunState = { enabled: boolean; lastKey?: string | null; changedAt?: Date | null };

/** The run a task owes right now, or null. `key` is the local date it belongs to. */
export function dueOccurrence(task: Pick<ScheduleTask, "hour" | "minute" | "days"> & RunState, timeZone: string, now: Date) {
  if (!task.enabled) return null;
  for (const offset of [0, -1]) {
    const run = occurrence(task, timeZone, now, offset);
    if (!run || run.start > now || now.getTime() - run.start.getTime() >= TASK_WINDOW_MS) continue;
    // Saving a task just after its time must not run it straight away.
    if (task.changedAt && run.start < task.changedAt) continue;
    return task.lastKey === run.key ? null : run;
  }
  return null;
}

export function nextRun(task: Pick<ScheduleTask, "hour" | "minute" | "days"> & RunState, timeZone: string, now: Date): string | null {
  if (!task.enabled) return null;
  for (let offset = 0; offset <= 7; offset++) {
    const run = occurrence(task, timeZone, now, offset);
    if (run && run.start > now) return run.start.toISOString();
  }
  return null;
}

function parseTask(input: unknown): ScheduleTask | string {
  if (!input || typeof input !== "object") return "A task could not be read.";
  const t = input as Record<string, unknown>;
  const whole = (value: unknown, max: number) => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max;
  if (!SCHEDULE_ACTIONS.includes(t.action as ScheduleAction)) return "Choose what each task should do.";
  if (typeof t.enabled !== "boolean" || !whole(t.hour, 23) || !whole(t.minute, 59) || (t.minute as number) % 15) return "Choose a time on the quarter hour for each task.";
  if (!Array.isArray(t.days) || !t.days.length || t.days.length > 7 || new Set(t.days).size !== t.days.length || !t.days.every((d) => whole(d, 6))) return "Choose at least one day for each task.";
  // Control characters would end the console command early.
  const message = typeof t.message === "string" ? t.message.replace(/[\u0000-\u001f\u007f";\\]/g, " ").replace(/\s+/g, " ").trim() : "";
  if (message.length > MAX_MESSAGE_LENGTH) return `Keep messages to ${MAX_MESSAGE_LENGTH} characters.`;
  if (t.action === "message" && !message) return "Write the message players should see.";
  return {
    id: typeof t.id === "string" && /^[a-f0-9]{24}$/.test(t.id) ? t.id : "",
    enabled: t.enabled, action: t.action as ScheduleAction, hour: t.hour as number, minute: t.minute as number,
    days: [...(t.days as number[])].sort((a, b) => a - b),
    whenBusy: t.whenBusy === "warn" ? "warn" : "wait",
    message: t.action === "message" ? message : "",
  };
}

export function parseSchedule(input: unknown): ScheduleInput | { error: string } {
  const value = input as { timeZone?: unknown; tasks?: unknown } | null;
  if (!validTimeZone(value?.timeZone)) return { error: "Choose a time zone." };
  if (!Array.isArray(value?.tasks) || value.tasks.length > MAX_SCHEDULE_TASKS) return { error: `A server can have up to ${MAX_SCHEDULE_TASKS} tasks.` };
  const tasks: ScheduleTask[] = [];
  for (const row of value.tasks) {
    const task = parseTask(row);
    if (typeof task === "string") return { error: task };
    if (task.id && tasks.some((t) => t.id === task.id)) return { error: "The same task was sent twice." };
    tasks.push(task);
  }
  return { timeZone: value.timeZone, tasks };
}

/** Whether an edit changes when or what a task runs, so its history no longer applies. */
export function sameRun(a: ScheduleTask, b: ScheduleTask): boolean {
  return a.enabled === b.enabled && a.action === b.action && a.hour === b.hour && a.minute === b.minute && a.days.join() === b.days.join();
}

/** The single weekly UTC window servers had before schedules, shown as the first task. */
export function legacyTask(window: { enabled?: boolean; action?: string; hourUTC?: number; daysUTC?: number[] } | null | undefined): ScheduleTask | null {
  if (!window?.enabled) return null;
  return {
    id: "", enabled: true, action: window.action === "configuration-backup" ? "configuration-backup" : "restart",
    hour: window.hourUTC ?? 6, minute: 0, days: window.daysUTC?.length ? [...window.daysUTC] : [0, 1, 2, 3, 4, 5, 6], whenBusy: "wait", message: "",
  };
}
