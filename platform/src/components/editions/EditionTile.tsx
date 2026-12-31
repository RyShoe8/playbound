"use client";

import Image from "next/image";
import { useState } from "react";

/** A small release illustration beside the edition name, never a gallery image. */
export function EditionTile({ src, title, compact = false }: { src: string; title: string; compact?: boolean }) {
  const [failed, setFailed] = useState<string>();
  if (!src || failed === src) return null;
  return (
    <Image
      src={src}
      alt={`${title} cover art`}
      width={compact ? 28 : 64}
      height={compact ? 42 : 96}
      className={compact ? "shrink-0 rounded object-contain" : "edition-tile"}
      onError={() => setFailed(src)}
    />
  );
}
