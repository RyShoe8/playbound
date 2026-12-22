"use client";

import { useProgressiveList } from "@/hooks/useProgressiveList";
import { useEffect, useMemo, useState } from "react";
import { Gift, Tag } from "lucide-react";
import type { FreeOfferRecord } from "@/lib/freeOffers/types";
import { storeShortName, storeColor } from "@/lib/freeOffers/labels";
import type { DealContentType, DiscountedGame } from "@/lib/dealsShared";
import { inferGameGenres, cleanDealTitle, dealContentType } from "@/lib/dealsShared";
import { ActiveOffersGrid } from "@/components/ActiveOffersGrid";
import { DiscountedGameCard } from "@/components/DiscountedGameCard";
import { EmptyHint } from "@/components/ui/bits";
import { cn } from "@/lib/utils";

/**
 * The filter bar and both result sections for /deals.
 *
 * A client component because the filtering is instant and the data is already
 * on the page — refetching or navigating to change a chip would be slower and
 * worse. The server component above it keeps the fetching, the JSON-LD and the
 * standing editorial copy.
 *
 * Four independent filters:
 *   - **Type** narrows to games, soundtracks or DLC.
 *   - **Kind** narrows to free giveaways or discounts.
 *   - **Store** narrows both at once on the shared store key vocabulary.
 *   - **Genre** narrows deals and giveaways by inferred or catalog genre.
 *
 * Note this does not replace the device-compatibility filter. That still lives
 * in ActiveOffersGrid and composes underneath: this decides which offers are
 * eligible, and that decides which of them run on the viewer's machine.
 */

type Kind = "all" | "free" | "discounted";
const ALL_STORES = "all" as const;
const ALL_GENRES = "all" as const;

type ContentFilter = "all" | DealContentType;
const CONTENT_OPTIONS: { key: ContentFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "game", label: "Games" },
  { key: "soundtrack", label: "Soundtracks" },
  { key: "dlc", label: "DLC" },
];
function contentFromUrl(): ContentFilter {
  const value = new URL(window.location.href).searchParams.get("content");
  return value === "game" || value === "soundtrack" || value === "dlc" ? value : "all";
}
function offerTitle(o: FreeOfferRecord): string {
  return cleanDealTitle(o.unmatchedTitle || (o.metadata?.title as string) || o.gameSlug || "");
}

type StoreOption = { key: string; label: string; color?: string };

export function DealsBrowser({
  offers,
  discounted,
  minPercentOff,
  initialKind,
}: {
  offers: FreeOfferRecord[];
  discounted: DiscountedGame[];
  minPercentOff: number;
  initialKind: Kind;
}) {
  const [kind, setKind] = useState<Kind>(initialKind);
  const [store, setStore] = useState<string>(ALL_STORES);
  const [genre, setGenre] = useState<string>(ALL_GENRES);
  const [content, setContent] = useState<ContentFilter>("all");

  useEffect(() => {
    const syncFromUrl = () => {
      const type = new URL(window.location.href).searchParams.get("type");
      setKind(type === "free" ? "free" : type === "75-off" ? "discounted" : "all");
      syncContent();
    };
    const syncContent = () => setContent(contentFromUrl());
    syncContent();
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  function selectKind(next: Kind) {
    setKind(next);
    const url = new URL(window.location.href);
    if (next === "all") url.searchParams.delete("type");
    else url.searchParams.set("type", next === "free" ? "free" : "75-off");
    window.history.pushState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }

  function selectContent(next: ContentFilter) {
    setContent(next);
    const url = new URL(window.location.href);
    if (next === "all") url.searchParams.delete("content");
    else url.searchParams.set("content", next);
    window.history.pushState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }

  /*
   * Options come from what is actually on the page, not from the full store
   * vocabulary. Offering a filter that can only ever return nothing is a worse
   * experience than not offering it.
   */
  const storeOptions = useMemo<StoreOption[]>(() => {
    const seen = new Map<string, StoreOption>();
    for (const o of offers) {
      if (!seen.has(o.store)) {
        seen.set(o.store, {
          key: o.store,
          label: storeShortName(o.store),
          color: storeColor(o.store),
        });
      }
    }
    for (const g of discounted) {
      if (g.storeKey && !seen.has(g.storeKey)) {
        seen.set(g.storeKey, { key: g.storeKey, label: g.storeName ?? g.storeKey });
      }
    }
    return [...seen.values()].sort((a, b) => a.label.localeCompare(b.label));
  }, [offers, discounted]);

  const genreOptions = useMemo<string[]>(() => {
    const counts = new Map<string, number>();
    for (const g of discounted) {
      const gList = g.genres?.length ? g.genres : inferGameGenres(g.title);
      for (const item of gList) {
        counts.set(item, (counts.get(item) || 0) + 1);
      }
    }
    for (const o of offers) {
      const title = cleanDealTitle(
        o.unmatchedTitle || (o.metadata?.title as string) || o.gameSlug || ""
      );
      const oList = o.genres?.length ? o.genres : inferGameGenres(title);
      for (const item of oList) {
        counts.set(item, (counts.get(item) || 0) + 1);
      }
    }
    return Array.from(counts.keys()).sort((a, b) => {
      const diff = (counts.get(b) || 0) - (counts.get(a) || 0);
      return diff !== 0 ? diff : a.localeCompare(b);
    });
  }, [offers, discounted]);

  const visibleOffers = useMemo(() => {
    let list = offers;
    if (content !== "all") {
      list = list.filter((o) => dealContentType(offerTitle(o)) === content);
    }
    if (store !== ALL_STORES) {
      list = list.filter((o) => o.store === store);
    }
    if (genre !== ALL_GENRES) {
      const target = genre.toLowerCase();
      list = list.filter((o) => {
        const title = cleanDealTitle(
          o.unmatchedTitle || (o.metadata?.title as string) || o.gameSlug || ""
        );
        const oList = o.genres?.length ? o.genres : inferGameGenres(title);
        return oList.some((g) => g.toLowerCase() === target);
      });
    }
    return list;
  }, [offers, store, genre, content]);

  const visibleDiscounted = useMemo(() => {
    let list = discounted;
    if (content !== "all") {
      list = list.filter((g) => g.contentType === content);
    }
    if (store !== ALL_STORES) {
      list = list.filter((g) => g.storeKey === store);
    }
    if (genre !== ALL_GENRES) {
      const target = genre.toLowerCase();
      list = list.filter((g) => {
        const gList = g.genres?.length ? g.genres : inferGameGenres(g.title);
        return gList.some((item) => item.toLowerCase() === target);
      });
    }
    return list;
  }, [discounted, store, genre, content]);

  // Sale cards appear in batches as the reader scrolls (no pagination); the
  // counts and filters above still cover every deal.
  const { visible: shownDiscounted, sentinel: discountedSentinel, hasMore: moreDiscounted, loadMore } = useProgressiveList(visibleDiscounted, {
    resetKey: `${store}|${genre}|${kind}|${content}`,
  });

  const showFree = kind !== "discounted";
  const showDiscounted = kind !== "free";
  const nothingAtAll =
    (!showFree || visibleOffers.length === 0) &&
    (!showDiscounted || visibleDiscounted.length === 0);

  return (
    <div className="space-y-8">
      {/* ── Filters ─────────────────────────────────────────────── */}
      <div className="pb-offer-controls space-y-3 rounded-2xl border border-border bg-card p-4">
        <FilterRow label="Show">
          <Chip label="All deals" active={kind === "all"} onClick={() => selectKind("all")} />
          <Chip
            label={`Free (${visibleOffers.length})`}
            active={kind === "free"}
            onClick={() => selectKind("free")}
          />
          <Chip
            label={`${minPercentOff}% off or more (${visibleDiscounted.length})`}
            active={kind === "discounted"}
            onClick={() => selectKind("discounted")}
          />
        </FilterRow>

        <label className="new-mobile-genre"><span>Type</span><select value={content} onChange={event => selectContent(event.target.value as ContentFilter)}>{CONTENT_OPTIONS.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}</select></label>
        <div className="new-desktop-genres"><FilterRow label="Type">
          {CONTENT_OPTIONS.map((o) => (
            <Chip key={o.key} label={o.label} active={content === o.key} onClick={() => selectContent(o.key)} />
          ))}
        </FilterRow></div>

        {storeOptions.length > 1 && (
          <>
          <label className="new-mobile-genre"><span>Store</span><select value={store} onChange={event => setStore(event.target.value)}><option value={ALL_STORES}>All stores</option>{storeOptions.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}</select></label>
          <div className="new-desktop-genres"><FilterRow label="Store">
            <Chip
              label="All stores"
              active={store === ALL_STORES}
              onClick={() => setStore(ALL_STORES)}
            />
            {storeOptions.map((opt) => (
              <Chip
                key={opt.key}
                label={opt.label}
                active={store === opt.key}
                color={opt.color}
                onClick={() => setStore(opt.key)}
              />
            ))}
          </FilterRow></div>
          </>
        )}

        {genreOptions.length > 1 && (
          <>
          <label className="new-mobile-genre"><span>Genre</span><select value={genre} onChange={event => setGenre(event.target.value)}><option value={ALL_GENRES}>All genres</option>{genreOptions.map(option => <option key={option} value={option}>{option}</option>)}</select></label>
          <div className="new-desktop-genres"><FilterRow label="Genre">
            <Chip
              label="All genres"
              active={genre === ALL_GENRES}
              onClick={() => setGenre(ALL_GENRES)}
            />
            {genreOptions.map((g) => (
              <Chip
                key={g}
                label={g}
                active={genre.toLowerCase() === g.toLowerCase()}
                onClick={() =>
                  setGenre(genre.toLowerCase() === g.toLowerCase() ? ALL_GENRES : g)
                }
              />
            ))}
          </FilterRow></div>
          </>
        )}
        {(kind !== "all" || content !== "all" || store !== ALL_STORES || genre !== ALL_GENRES) && <button type="button" className="text-sm font-semibold text-primary hover:underline" onClick={() => {selectKind("all");selectContent("all");setStore(ALL_STORES);setGenre(ALL_GENRES);}}>Clear filters</button>}
      </div>

      {nothingAtAll && (
        <EmptyHint icon={Gift}>
          <p className="font-semibold">Nothing matches those filters</p>
          <p className="text-xs">
            Try &ldquo;All deals&rdquo; and &ldquo;All stores&rdquo; to see everything currently
            available.
          </p>
        </EmptyHint>
      )}

      {/* ── Discounts ───────────────────────────────────────────── */}
      {showDiscounted && visibleDiscounted.length > 0 && (
        <section className="space-y-4">
          <div>
            <div className="flex items-center gap-2">
              <Tag className="size-5 text-muted-foreground" />
              <h2 className="text-2xl font-bold tracking-tight">On sale now</h2>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {visibleDiscounted.length === 1 ? "One deal" : `${visibleDiscounted.length} deals`}{" "}
              at {minPercentOff}% off or more, found across the stores.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {shownDiscounted.map((game, i) => (
              <div key={game.slug || `${game.storeKey || "deal"}-${game.title}-${game.currentPriceCents}-${i}`} className="cv-card">
                <DiscountedGameCard game={game} />
              </div>
            ))}
          </div>
          {discountedSentinel}
          {moreDiscounted && <button type="button" onClick={loadMore} className="mx-auto block rounded-full border border-border bg-card px-5 py-2 text-sm font-bold hover:border-primary/40">Load more deals ({shownDiscounted.length} of {visibleDiscounted.length})</button>}
        </section>
      )}

      {/* ── Free giveaways ──────────────────────────────────────── */}
      {showFree && visibleOffers.length > 0 && (
        <section className="space-y-4">
          <div>
            <div className="flex items-center gap-2">
              <Gift className="size-5 text-muted-foreground" />
              <h2 className="text-2xl font-bold tracking-tight">Free right now</h2>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {visibleOffers.length === 1 ? "One time-limited giveaway" : `${visibleOffers.length} time-limited giveaways`}{" "}
              you can claim before they expire.
            </p>
          </div>
          <ActiveOffersGrid offers={visibleOffers} landscape />
        </section>
      )}
    </div>
  );
}

function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-12 shrink-0 text-xs font-bold uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function Chip({
  label,
  active,
  onClick,
  color,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  color?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition-colors",
        active
          ? "bg-primary text-primary-foreground"
          : "bg-secondary text-muted-foreground hover:bg-secondary/80 hover:text-foreground"
      )}
      // A store's own colour only reads as "selected" when it is the active
      // chip; unselected chips stay neutral so the row does not become a
      // rainbow the eye cannot parse.
      style={active && color ? { background: color, color: "#fff" } : undefined}
    >
      {label}
    </button>
  );
}
