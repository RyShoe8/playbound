"use client";

import { useState } from "react";

export function cropQuality(width: number, height: number) {
  const lines = Math.floor(Math.min(height, (width * 9) / 16));
  return {
    lines,
    quality:
      lines >= 1440 ? "1440p or higher" : lines >= 1080 ? "Full HD" : lines >= 720 ? "720p" : "Below 720p",
  };
}

export function ArtworkPreview({ src }: { src: string }) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const result = size && cropQuality(size.width, size.height);
  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <p className="text-sm font-semibold">Artwork across PlayBound</p>
      <div className="grid grid-cols-3 gap-2">
        {(["Poster", "Launch screen", "Ultrawide"] as const).map((label, i) => (
          <figure key={label} className="flex flex-col justify-end">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt={label + " crop"}
              referrerPolicy="no-referrer"
              style={{
                aspectRatio: ["2/3", "16/9", "21/9"][i],
                width: i === 0 ? "48%" : "100%",
                objectFit: "cover",
              }}
              className="rounded-md"
              onLoad={(event) =>
                setSize({
                  width: event.currentTarget.naturalWidth,
                  height: event.currentTarget.naturalHeight,
                })
              }
              onError={() => setFailed(true)}
            />
            <figcaption className="text-xs text-muted-foreground">{label}</figcaption>
          </figure>
        ))}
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
