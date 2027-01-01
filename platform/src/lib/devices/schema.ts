import { z } from "zod";
import { isIP } from "node:net";

function isPrivateLanIp(value: string) {
  if (isIP(value) !== 4) return false;
  const [a, b] = value.split(".").map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** POST /api/devices — a launcher registering/updating itself. */
export const registerDeviceSchema = z.object({
  platform: z.enum(["windows","macos","linux"]).optional(),
  deviceId: z.string().trim().min(10).max(80),
  name: z.string().trim().min(1).max(120),
  lanAddresses: z.array(z.string().refine(isPrivateLanIp, "A LAN address must be a private IPv4 address")).max(8).optional(),
  hostPort: z.number().int().min(1).max(65535).nullable().optional(),
  capabilities: z
    .object({
      rubylightHost:z.boolean().optional(),
      nightjarClient:z.boolean().optional(),
      remotePlayV2: z.boolean().optional(),
      remotePlayHost: z.boolean().optional(),
      remotePlayClient: z.boolean().optional(),
      hardwareEncode: z.boolean().optional(),
      hardwareDecode: z.boolean().optional(),
    })
    .optional(),
});

/** PATCH /api/devices — naming any computer on this account, even while it is offline. */
export const renameDeviceSchema = z
  .object({
    deviceId: z.string().trim().min(10).max(80),
    // Same rule the launcher applies to its own name, which it may adopt from here.
    name: z.string().trim().min(1, "Enter a computer name.").max(120).regex(/^[^\x00-\x1f\x7f]+$/, "Enter a valid computer name."),
  })
  .strict();

export type RegisterDeviceInput = z.infer<typeof registerDeviceSchema>;

export const streamingPermissionSchema = z.object({
  deviceId: registerDeviceSchema.shape.deviceId,
  streamingAllowed: z.boolean(),
}).strict();
