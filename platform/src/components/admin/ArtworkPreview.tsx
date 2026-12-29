"use client";

import { useState } from "react";

import { cropQuality, cropSize } from "@/lib/admin/artwork";
export { cropQuality };

// Match the launcher curtain's poster and panorama limits in experience.js.
// A center crop here can otherwise hide a project title that ships in full.
export function launchPreviewFit(width: number, height: number) {
  const ratio = width / height;
  return ratio < 1.55 || ratio > 2.4;
}

const previews = [
  ["Poster", 2, 3],
  ["Phone", 9, 16],
  ["Card", 3, 4],
  ["Launch screen", 16, 9],
  ["Ultrawide", 21, 9],
  ["TV", 16, 9],
] as const;

export function ArtworkPreview({ src, onSize }: {
  src: string;
  onSize?: (size: { width: number; height: number }) => void;
}) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const result = size && cropQuality(size.width, size.height);
  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <p className="text-sm font-semibold">Artwork across PlayBound</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {previews.map(([label, across, down]) => {
          const fit = size && (label === "TV" || label === "Launch screen" || label === "Ultrawide")
            && launchPreviewFit(size.width, size.height);
          const panel = fit && size.width / size.height < 1.55;
          const pixels = size && (fit ? size : cropSize(size.width, size.height, across, down));
          return (
            <figure key={label} className="flex min-w-0 flex-col justify-end break-words">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={label + " crop"}
                referrerPolicy="no-referrer"
                style={{
                  aspectRatio: across + "/" + down,
                  width: across < down ? "56%" : "100%",
                  objectFit: panel ? "scale-down" : fit ? "contain" : "cover",
                  boxSizing: "border-box",
                  padding: panel ? "3% 4% 3% 47%" : undefined,
                }}
                className="rounded-md bg-secondary"
                onLoad={(event) => {
                  const image = event.currentTarget;
                  const native = { width: image.naturalWidth, height: image.naturalHeight };
                  setSize(previous => previous?.width === native.width && previous.height === native.height ? previous : native);
                  if (label === "Poster") onSize?.(native);
                }}
                onError={() => setFailed(true)}
              />
              <figcaption className="text-xs text-muted-foreground">
                {label}
                {panel ? " · Beside title" : fit ? " · Fit" : ""}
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
