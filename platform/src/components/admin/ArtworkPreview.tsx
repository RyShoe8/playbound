"use client";

import { useState } from "react";

import { cropQuality, cropSize } from "@/lib/admin/artwork";
export { cropQuality };

const previews = [
  ["Poster", 2, 3],
  ["Phone", 9, 16],
  ["Card", 3, 4],
  ["Launch screen", 16, 9],
  ["Ultrawide", 21, 9],
  ["TV", 16, 9],
] as const;

export function ArtworkPreview({ src }: { src: string }) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const result = size && cropQuality(size.width, size.height);
  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <p className="text-sm font-semibold">Artwork across PlayBound</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {previews.map(([label, across, down]) => {
          const fit = label === "TV" && size && size.width < size.height;
          const pixels = size && (fit ? size : cropSize(size.width, size.height, across, down));
          return (
            <figure key={label} className="flex flex-col justify-end">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={label + " crop"}
                referrerPolicy="no-referrer"
                style={{
                  aspectRatio: across + "/" + down,
                  width: across < down ? "56%" : "100%",
                  objectFit: fit ? "contain" : "cover",
                }}
                className="rounded-md bg-secondary"
                onLoad={(event) =>
                  setSize({
                    width: event.currentTarget.naturalWidth,
                    height: event.currentTarget.naturalHeight,
                  })
                }
                onError={() => setFailed(true)}
              />
              <figcaption className="text-xs text-muted-foreground">
                {label}
                {fit ? " · Fit" : ""}
                {pixels && (
                  <span className="block tabular-nums">
                    {pixels.width} × {pixels.height}
                  </span>
                )}
              </figcaption>
            </figure>
          );
        })}
      </div>
      <p role="status" className="text-xs">
        {failed
          ? "Unable to load this image. Check the URL before saving."
          : size && result
            ? size.width +
              " × " +
              size.height +
              " · 16∶9 crop reaches " +
              result.quality +
              ". " +
              (result.lines < 1080
                ? "For a sharp loading screen, add approved wide art. Aim for 2560 × 1440."
                : "Check the subject and lettering in each crop.")
            : "Checking source dimensions…"}
      </p>
    </div>
  );
}
