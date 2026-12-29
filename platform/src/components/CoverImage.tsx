"use client";

import Image from "next/image";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { canOptimizeImage } from "@/lib/imageHosts";

/** Next/Image that disappears on a dead URL so the gradient behind it shows. */
export function CoverImage({
  src,
  fallback,
  logo,
  alt,
  className,
  sizes,
}: {
  src: string;
  fallback?: string;
  logo?: string;
  alt: string;
  className?: string;
  sizes?: string;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const current = [src, fallback].find(url => url && !failed.includes(url));
  if (!current) return null;
  return (
    <Image
      key={current}
      src={current}
      alt={alt}
      fill
      // Only hosts next.config allowlists can be optimized; anything else has
      // to bypass the optimizer or next/image rejects the request.
      unoptimized={!canOptimizeImage(current)}
      style={current === logo ? { objectFit: "scale-down", background: "#0b1729" } : undefined}
      className={cn("object-cover", className)}
      sizes={sizes}
      onError={() => setFailed(previous => [...previous, current])}
    />
  );
}
