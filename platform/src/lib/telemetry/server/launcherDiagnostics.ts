import { z } from "zod";

// Only compact, launcher-relative JavaScript locations and action labels. Raw
// stacks, launch arguments, and arbitrary extra properties never belong here.
const frame = z.string().max(160).regex(/^(?:[\w@.-]+\/)*[\w.-]+\.[cm]?js:\d+:\d+$/)
  .refine(value => !value.includes(".."));
const action = z.string().max(160).regex(/^\d{1,3}s ago  [a-z][a-z_]{1,39}(?: [a-z0-9][a-z0-9_-]{0,49}){0,2}$/);
const version = z.string().max(40).regex(/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/);
const count = z.number().int().nonnegative();
const diagnostics = z.object({
  at: z.string().datetime().optional(),
  kind: z.string().max(50).regex(/^[A-Za-z]+$/).optional(),
  syscall: z.string().max(32).regex(/^[A-Za-z_]+$/).optional(),
  errno: z.number().int().optional(),
  frames: z.array(frame).max(6).catch([]),
  activity: z.array(action).max(8).catch([]),
  uptimeSec: count.optional(),
  rssMB: count.optional(),
  freeMB: count.optional(),
  electron: version.optional(),
  node: version.optional(),
  packaged: z.boolean().optional(),
});

export type LauncherDiagnostics = z.infer<typeof diagnostics>;

export function parseLauncherDiagnostics(value: unknown) {
  return diagnostics.safeParse(value).data;
}

export function diagnosticLines(d: LauncherDiagnostics | undefined): string[] {
  if (!d) return [];
  const runtime = [
    d.packaged === undefined ? null : d.packaged ? "packaged" : "development",
    d.electron && "Electron " + d.electron, d.node && "Node " + d.node,
  ].filter(Boolean).join(" · ");
  return [
    d.at && "Occurred on device: " + d.at,
    d.kind && "Error type: " + d.kind,
    d.syscall && "System call: " + d.syscall,
    d.errno != null && "Native errno: " + d.errno,
    runtime && "Runtime: " + runtime,
    d.uptimeSec != null && "Launcher uptime: " + d.uptimeSec + "s",
    d.rssMB != null && "Launcher memory: " + d.rssMB + " MB",
    d.freeMB != null && "Free system memory: " + d.freeMB + " MB",
    d.frames.length && "Launcher calls (most recent first)\n" + d.frames.join("\n"),
    d.activity.length && "Recent activity (oldest first)\n" + d.activity.join("\n"),
  ].filter((line): line is string => typeof line === "string" && !!line);
}
