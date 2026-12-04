import { useSyncExternalStore } from "react";
import type { DeviceType } from "@/lib/compatibility/compatibility";
import { clientDeviceType } from "@/lib/compatibility/clientDevice";

export type DeviceInfo = {
  type: DeviceType;
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
};

const CHANGE_EVENT = "pb-device-change";

function subscribe(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;

  const notify = () => {
    window.dispatchEvent(new Event(CHANGE_EVENT));
    onChange();
  };

  window.addEventListener("resize", notify);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("resize", notify);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function readClientType(): DeviceType {
  return clientDeviceType(navigator.userAgent, navigator.maxTouchPoints);
}

function toInfo(type: DeviceType): DeviceInfo {
  return {
    type,
    isMobile: type === "mobile",
    isTablet: type === "tablet",
    isDesktop: type === "desktop" || type === "macos" || type === "linux",
  };
}

/**
 * Current OS/device class, independent of responsive layout breakpoints;
 * optional `ssrSeed` avoids a wrong first guess before hydrate.
 */
export function useDevice(ssrSeed: DeviceType = "desktop"): DeviceInfo {
  const clientType = useSyncExternalStore(
    subscribe,
    readClientType,
    () => ssrSeed
  );

  return toInfo(clientType);
}
