import { findHardwareProfileForUser } from "@/lib/models/UserHardwareProfile";
import HardwareGpu from "@/lib/models/HardwareGpu";
import type { UserHardwareForCompat } from "./compatibility";

// Detail pages and the catalog must choose the same PC, GPU tier and install drive.
export async function hardwareForRatings(userId: string, deviceId: string | null) {
  const profile = await findHardwareProfileForUser(userId, deviceId);
  if (!profile) return null;
  const idx = profile.primaryGpuIndex;
  const primary =
    idx != null && Array.isArray(profile.gpus) ? profile.gpus[idx] : profile.gpus?.[0];
  const userCompat: UserHardwareForCompat = {
    osFamily: profile.os?.family,
    arch: profile.os?.arch,
    cpuDisplay: profile.cpu?.displayName || profile.cpu?.rawName,
    cpuTier: (profile.cpu?.tier as UserHardwareForCompat["cpuTier"]) || "unknown",
    gpuDisplay: primary?.displayName || primary?.rawName || null,
    gpuTier: "unknown",
    vramMB: primary?.vramMB ?? null,
    ramMB: profile.memory?.totalMB ?? null,
    // Other drives cannot contribute space to a single installation.
    storageMB: profile.storage?.installDrive?.freeMB ?? null,
  };
  if (primary?.hardwareGpuId) {
    const gpuDoc = await HardwareGpu.findById(primary.hardwareGpuId).lean();
    if (gpuDoc?.tier) {
      userCompat.gpuTier = gpuDoc.tier as UserHardwareForCompat["gpuTier"];
    }
  }
  return userCompat;
}
