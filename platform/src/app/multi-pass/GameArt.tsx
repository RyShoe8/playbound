"use client";
import { getImageProps } from "next/image";
import { useState } from "react";
import { canOptimizeImage } from "@/lib/imageHosts";

/** A cover, with the title behind it when there is none or it fails to load. */
export function GameArt({ game, className = "hf-art" }: { game: { title: string; cover?: string }; className?: string }) {
  const [broken, setBroken] = useState(false);
  const src = game.cover && !broken ? getImageProps({ src: game.cover, alt: "", width: 256, height: 342, unoptimized: !canOptimizeImage(game.cover) }).props.src : "";
  return (
    <span className={className}>
      <span className="hf-art-name" aria-hidden>{game.title}</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && <img src={src} alt={`${game.title} cover art`} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(true)} />}
    </span>
  );
}
