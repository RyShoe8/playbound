"use client";

import { ArtworkPreview } from "../ArtworkPreview";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { MediaRow } from "@/lib/integrations/media";
import { cardSource } from "@/lib/artwork/card";

type Gallery = { shots: string[]; revision: string; wide: number; poster: number; undo: boolean };
type Change = { kind: "undo" } | { kind: "keep"; card: string } | { kind: "select"; wide: number; poster: number };
const button = "rounded-lg border border-border px-3 py-1.5 text-xs font-semibold hover:bg-secondary disabled:opacity-50";

function Picture({ src, label, fit = false, banner = false }: { src?: string; label: string; fit?: boolean; banner?: boolean }) {
  const [failed, setFailed] = useState("");
  const [small, setSmall] = useState("");
  return <figure className="min-w-0">
    <div className="flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-black/70 text-xs text-white">
      {src && src !== failed ?
        // Admin-only inspection includes original project images outside the optimizer.
        // eslint-disable-next-line @next/next/no-img-element
        <img key={src} src={src} alt={label} loading="lazy" referrerPolicy="no-referrer"
          className={fit ? "h-full w-full object-contain" : "h-full w-full object-cover"}
          onError={() => setFailed(src)} onLoad={({ currentTarget: image }) => {
            if (banner && image.naturalWidth >= image.naturalHeight * 2.7) {
              image.style.objectFit = "contain";
              return;
            }
            if (!fit && (image.naturalWidth < 640 || image.naturalHeight < 360)) setSmall(src);
          }} /> : src ? "Unavailable" : "None"}
    </div>
    <figcaption className="mt-1 text-xs">{label}{src && src === small && " · Check crop"}</figcaption>
  </figure>;
}

function Listing({ slug, row, base }: { slug: string; row: MediaRow; base: MediaRow }) {
  const router = useRouter();
  const [gallery, setGallery] = useState<Gallery>();
  const [wide, setWide] = useState(-1);
  const [poster, setPoster] = useState(-1);
  const [inspect, setInspect] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const endpoint = "/api/admin/games/" + encodeURIComponent(slug) + "/integrations/media";
  async function request(change?: Change) {
    setBusy(true);
    setMessage("");
    try {
      const res = change ? await fetch(endpoint, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ editionId: row.id, revision: gallery?.revision, change }),
      }) : await fetch(endpoint + (row.id ? "?editionId=" + encodeURIComponent(row.id) : ""), { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 409) setGallery(undefined);
        setMessage(data.error || "Reopen this selection.");
      } else if (change) {
        setGallery(undefined);
        setMessage(change.kind === "undo" ? "Restored previous artwork." : "Saved. Reopen to undo.");
        router.refresh();
      } else {
        setGallery(data);
        setWide(data.wide);
        setPoster(data.poster);
      }
    } catch { setMessage("Could not reach the catalog. Try again."); }
    finally { setBusy(false); }
  }
  const staged = gallery?.shots[wide];
  const changed = gallery && (wide !== gallery.wide || poster !== gallery.poster);
  const cover = row.cover || base.cover;
  return <section className="space-y-3 border-t border-border py-3">
    <div className="flex flex-wrap items-baseline gap-x-3">
      <strong>{row.name}</strong>
      <span className="text-xs text-muted-foreground">{row.id ? "Edition" : "Base game"} · {row.source} · {row.count} screenshots · {row.videos} videos</span>
    </div>
    {row.id && row.coverIssue && row.cover && <p className="text-xs">{row.coverIssue}</p>}
    {row.shared && <p>{row.sharedKept ? "Shared intentionally with " : "Same card as "}{row.shared}.</p>}
    {row.gaps.length > 0 && <p className="text-xs text-muted-foreground">Missing {row.gaps.join(", ")}. {row.id ? "Edition extras are optional." : "Only the cover and three screenshots are required."}</p>}
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Picture src={row.card} banner={!!row.id} label="Current card" fit={!!row.logo && row.card === row.logo} />
      <Picture src={row.wide} label="Landscape" />
      <Picture src={row.poster} label="Library" fit />
      <Picture src={row.logo || row.wordmark} label={row.wordmark ? "PlayBound wordmark" : "Logo"} fit />
    </div>
    {row.reference && <p className="text-xs">The preview uses base-game artwork until an edition capture is available.</p>}
    <div className="flex flex-wrap items-center gap-3">
      {(staged || row.wide) && <button type="button" className={button} aria-expanded={inspect}
        onClick={() => setInspect(!inspect)}>{inspect ? "Hide crops" : "Check crops"}</button>}
      {row.editable && <button type="button" className={button} disabled={busy}
        onClick={() => gallery ? setGallery(undefined) : request()}>{gallery ? "Cancel" : "Compare gallery"}</button>}
      <a className="text-xs text-primary underline" href={row.editor + "#media"}>Refresh or upload a capture</a>
    </div>
    {inspect && (staged || row.wide) && <ArtworkPreview key={staged || row.wide} src={(staged || row.wide)!} />}
    {gallery && <fieldset disabled={busy} className="min-w-0 space-y-3 rounded-xl bg-secondary/40 p-3">
      {gallery.shots.length ? <>
        <p className="text-xs">Choose a gameplay shot. The original cover and gallery order stay intact.</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {gallery.shots.map((url, i) => <div key={url}>
            <Picture src={url} label={"Shot " + (i + 1)} />
            <div className="mt-1 flex flex-wrap gap-1">
              {(["Landscape", "Library"] as const).map((role, j) =>
                <button type="button" key={role} className={button + " aria-pressed:bg-primary aria-pressed:text-primary-foreground"}
                  aria-label={role + " from shot " + (i + 1)} aria-pressed={(j ? poster : wide) === i}
                  onClick={() => j ? setPoster(i) : setWide(i)}>{role}</button>)}
            </div>
          </div>)}
        </div>
      </> : <p>No eligible screenshots. Upload a clean capture without chat, account details or overlays.</p>}
      {changed && <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {staged && <>
          <Picture src={cardSource(staged) ? staged : cover} banner={!!row.id} label={cardSource(staged) ? "New card" : "Cover stays on grid"} />
          <Picture src={staged} label="New landscape" />
        </>}
        {gallery.shots[poster] && <Picture src={gallery.shots[poster]} label="New Library image" fit />}
      </div>}
      <div className="flex flex-wrap gap-2">
        {changed && <button type="button" className={button + " bg-primary text-primary-foreground"} onClick={() => request({ kind: "select", wide, poster })}>
          {row.published ? "Save public artwork" : "Save artwork"}</button>}
        {(wide >= 0 || poster >= 0) && <button type="button" className={button} onClick={() => { setWide(-1); setPoster(-1); }}>Use default images</button>}
        {row.shared && !row.sharedKept && row.card && !changed && <button type="button" className={button} onClick={() => request({ kind: "keep", card: row.card! })}>Keep shared card</button>}
        {gallery.undo && <button type="button" className={button} onClick={() => request({ kind: "undo" })}>Undo last save</button>}
      </div>
    </fieldset>}
    <p role="status" className="text-xs">{busy ? "Working…" : message}</p>
  </section>;
}

export function IntegrationMedia({ slug, rows }: { slug: string; rows: MediaRow[] }) {
  const [open, setOpen] = useState(false);
  const shared = rows.filter(r => r.shared && !r.sharedKept).length;
  return <details className="min-w-0 sm:col-span-3" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer py-1 text-sm font-medium text-primary">
      Preview artwork{rows.length > 1 && " · Game and " + (rows.length - 1) + (rows.length === 2 ? " edition" : " editions")}
      {shared > 0 && " · " + shared + " shared to compare"}
    </summary>
    {open && rows.map(row => <Listing key={row.id ?? slug} row={row} slug={slug} base={rows[0]} />)}
  </details>;
}
