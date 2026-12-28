"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { mountCardInfo } from "../../../public/library-owned/cardInfo.mjs";

export function CardInfoLayer() {
  const pathname = usePathname();
  useEffect(mountCardInfo, [pathname]);
  return null;
}
