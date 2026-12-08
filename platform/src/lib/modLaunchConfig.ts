import { z } from "zod";

const runtimeSchema = z.object({
  url: z.string().max(2048).url().refine(value => {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.hash;
  }, "Use an HTTPS runtime URL without credentials or fragments"),
  archive: z.enum(["zip", "dmg"]),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  exeHint: z.string().min(1).max(240).refine(value => value !== "." && value !== ".." &&
    !/[\/\\<>:"|?*\x00-\x1f]/.test(value) && !/[. ]$/.test(value), "Use an executable or app filename"),
}).strict();
const zipRuntimeSchema = runtimeSchema.refine(value => value.archive === "zip", "DMG requires macOS");

/** Relative to the installed mod folder, with forward slashes on every OS. */
export const modLaunchConfigSchema = z.object({
  kind: z.literal("base-game"),
  runtimeByPlatform: z.object({ darwin: runtimeSchema.optional(), win32: zipRuntimeSchema.optional(),
    linux: zipRuntimeSchema.optional() }).strict().optional(),
  dataPath: z.string().min(1).max(240).refine(value => value === "." ||
    value.split("/").every(part => part && part !== "." && part !== ".." &&
      !/[\\<>:"|?*\x00-\x1f]/.test(part) && !/[. ]$/.test(part)), "Use a safe relative data folder"),
  args: z.array(z.string().min(1).max(1024).refine(arg => !/[\x00-\x1f]/.test(arg) &&
    (arg === "{dataDir}" || !/[{}]/.test(arg)), "Only the standalone {dataDir} placeholder is supported"))
    .min(1).max(32).refine(args => args.includes("{dataDir}"), "Include {dataDir} as an argument"),
}).strict();

export type ModLaunchConfig = z.infer<typeof modLaunchConfigSchema>;
