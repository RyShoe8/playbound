import { z } from "zod";

/** POST /api/remote-play/requests — a client device asks a host device (same account) to stream a game. */
export const createRemotePlayRequestSchema = z.object({
  provider: z.literal("nightjar").optional(),
  protocol: z.literal(2).optional(),
  targetProof: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  requestKey: z.string().uuid().optional(),
  hostDeviceId: z.string().trim().min(10).max(80),
  clientDeviceId: z.string().trim().min(10).max(80),
  gameSlug: z.string().trim().min(1).max(120),
  editionSlug: z.string().trim().min(1).max(120).nullable().optional(),
});

/** PATCH /api/remote-play/requests/[id] — host or client updating the handoff's status. */
export const patchRemotePlayRequestSchema = z.object({
  failureCode: z
    .enum([
      "HOST_CONTROLLER_UNAVAILABLE",
      "HOST_INSTALL_REQUIRED",
      "HOST_NOT_PAIRED",
      "HOST_GAME_LAUNCH_FAILED",
      "HOST_BUSY",
    ])
    .optional(),
  canEnd: z.boolean().optional(),
  video: z
    .object({
      samples: z.number().int().positive().max(20).optional(),
      codec: z.enum(["H.264", "H264", "H.265", "HEVC", "AV1"]).nullable(),
      ...Object.fromEntries(
        [
          "width",
          "height",
          "targetFps",
          "shownFps",
          "receivedFps",
          "mbps",
          "hostMs",
          "decodeMs",
          "rttMs",
          "lossPct",
        ].map((k) => [k, z.number().min(0).max(10000000).nullable()]),
      ),
    })
    .strict()
    .optional(),
  action: z
    .enum([
      "claim",
      "prepare",
      "ready",
      "frame",
      "heartbeat",
      "watch",
      "leave",
      "cancel",
      "decline",
      "finish",
      "quit",
      "interrupt",
      "resume",
    ])
    .optional(),
  generation: z.string().uuid().optional(),
  status: z.enum(["ready", "streaming", "ended", "declined"]).optional(),
  joinUrl: z.string().trim().url().max(500).optional(),
  terminationReason: z
    .enum(["player_exit", "game_crashed", "host_offline", "network_error", "repaired"])
    .nullable()
    .optional(),
});

export type CreateRemotePlayRequestInput = z.infer<typeof createRemotePlayRequestSchema>;
export type PatchRemotePlayRequestInput = z.infer<typeof patchRemotePlayRequestSchema>;
