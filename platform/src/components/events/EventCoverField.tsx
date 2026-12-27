"use client";

import Image from "next/image";
import { useRef } from "react";
import { Upload, X, Image as ImageIcon } from "@/components/icons";

export function EventCoverField({
  game: selectedGame, coverImage, setCoverImage, uploadingCover, setUploadingCover, setMessage, community = false,
}: {
  game?: { title: string; coverImage?: string | null };
  coverImage: string | null;
  setCoverImage: (url: string | null) => void;
  uploadingCover: boolean;
  setUploadingCover: (uploading: boolean) => void;
  setMessage: (message: string) => void;
  community?: boolean;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const effectiveCover = coverImage || selectedGame?.coverImage || null;

  async function handleCoverFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    setMessage("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/events/upload", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (res.ok && data.url) {
        setCoverImage(data.url);
      } else {
        setMessage(data.error || "Failed to upload cover image.");
      }
    } catch {
      setMessage("Failed to upload cover image.");
    } finally {
      setUploadingCover(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-2 text-sm">
      <span className="font-semibold flex items-center gap-1.5">
        <ImageIcon className="size-4 text-primary" /> Cover Photo{" "}
        <span className="font-normal text-muted-foreground">(optional)</span>
      </span>

      {effectiveCover ? (
        <div className="relative overflow-hidden rounded-xl border border-border bg-card/80">
          <div className="relative h-40 w-full">
            <Image fill unoptimized
              src={effectiveCover}
              alt="Event cover preview"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-background/90 via-background/30 to-transparent" />
            <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-xs font-semibold">
              <span className="text-foreground drop-shadow">
                {coverImage
                  ? "Custom cover photo uploaded"
                  : `Using ${selectedGame?.title || "game"} cover photo`}
              </span>
              {coverImage && (
                <button
                  type="button"
                  onClick={() => setCoverImage(null)}
                  className="flex items-center gap-1 rounded-md bg-destructive/80 px-2 py-1 text-destructive-foreground backdrop-blur-sm transition-colors hover:bg-destructive"
                >
                  <X className="size-3" /> Remove Custom
                </button>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {!community && <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={uploadingCover}
          onClick={() => fileInputRef.current?.click()}
          className="flex items-center gap-2 rounded-lg border border-border bg-secondary/60 px-3.5 py-2 text-xs font-bold text-foreground transition-colors hover:bg-secondary disabled:opacity-50"
        >
          <Upload className="size-3.5" />
          {uploadingCover
            ? "Uploading…"
            : coverImage
              ? "Change Cover Photo"
              : "Upload Cover Photo"}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleCoverFileChange}
        />
        {!coverImage && selectedGame?.coverImage && (
          <span className="text-xs text-muted-foreground">
            Defaults to game cover if not provided.
          </span>
        )}
      </div>}
      {community && <p className="text-xs text-muted-foreground">Your event uses the selected game’s cover artwork.</p>}
    </div>
  );
}
