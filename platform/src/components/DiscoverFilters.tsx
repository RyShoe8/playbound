"use client";
import { isGameCompatible } from "@/lib/compatibility/compatibility";
import { countGames, gameCountsBy } from "@/lib/catalogCounts";

import { useSession } from "next-auth/react";
import { inPreview } from "@/lib/preview";
import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { useSearchParams, usePathname } from "next/navigation";
import { PremiumSelect } from "@/components/ui/PremiumSelect";
import { Checkbox } from "@/components/ui/Checkbox";
import type { Genre } from "@/lib/data/types";
import type { DiscoverListingGame } from "@/lib/discoverListing";
import { DiscoveryPick } from "./DiscoveryPick";
import { fitsGroup, groupSizes } from "../../public/library-owned/discoveryPick.mjs";
import { CatalogHeading } from "./CatalogHeading";
import { catalogCount, matchesPerformance, performanceLabel, performanceOptions, profileHint, ratingError } from "../../public/library-owned/catalogControls.mjs";
import { useTelemetry } from "@/lib/telemetry";
import { useCompatibilityFilter } from "@/hooks/useCompatibilityFilter";
import { useDiscoveryMode } from "@/hooks/useDiscoveryMode";
import { useAccessTiers } from "@/components/AccessTiersProvider";
import { filterBySlugAccess } from "@/lib/access/discoveryMode";
import { filterGamesForPreference } from "@/lib/compatibility/compatibility";
import { CompatibleGamesFade } from "@/components/compatibility/useFilteredGames";
import { GenreGameRow } from "@/components/GenreGameRow";
import { useProgressiveList } from "@/hooks/useProgressiveList";
import { cn } from "@/lib/utils";
import { supportsMultiplayer } from "@/lib/multiplayer/support";
import { TAGS, FEATURES, normalizeTags } from "@/lib/gamePayload";
import { ChevronRight, SlidersHorizontal } from "@/components/icons";

/*
 * The filterable tag vocabulary, shared with /search.
 *
 * Both pages previously built this list their own way — /search from
 * TAGS, /discover from whatever strings the catalog happened to contain —
 * so the two filter panels never offered the same choices. Reading the one
 * constant is what keeps them honest; widening the vocabulary is an edit to
 * TAGS, which both pages then pick up.
 */
const CANONICAL_TAGS = new Set<string>(TAGS);

/*
 * Same contract for features. Counting these straight from the games was
 * safe while every feature in the catalog was also in FEATURES, but that
 * made the constant unable to retire anything: dropping a feature from it
 * removed the chip from /search and left it on /discover. Reading the
 * constant here is what lets a feature actually be retired in one place.
 */
const CANONICAL_FEATURES = new Set<string>(FEATURES);

/* ── Types ─────────────────────────────────────────────────── */

type SortOption = "name" | "players" | "popular";
type Ratings = Record<string, string>;

/* ── Main component ─────────────────────────────────────────── */

export function DiscoverFilters({
  games,
  noun = "game",
  intro,
  popular = [],
  newest = [],
}: {
  games: DiscoverListingGame[];
  noun?: "game" | "edition";
  intro?: React.ReactNode;
  /** Slugs, best first. Phones open on these instead of the alphabet. */
  popular?: string[];
  newest?: string[];
}) {
  const [playingNowBySlug, setPlayingNowBySlug] = useState<Record<string, number>>({});
  const { track } = useTelemetry();
  const { mode, device } = useCompatibilityFilter();
  const { mode: discoveryMode } = useDiscoveryMode();
  const tiers = useAccessTiers();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  const allCatalogGenres = useMemo(() => Array.from(new Set(games.flatMap((g) => g.genres))), [games]);
  const allCatalogTags = useMemo(() => Array.from(new Set(games.flatMap((g) => g.tags))), [games]);
  const allCatalogFeatures = useMemo(() => Array.from(new Set(games.flatMap((g) => g.features))), [games]);

  const redesign = inPreview("catalog");
  const [refine,setRefine] = useState(false);
  const initialGenre = useMemo(() => {
    const raw = searchParams.get("genre") || searchParams.get("genres") || "";
    if (!raw) return "";
    return raw.split(",").map(value=>value.trim()).filter(Boolean).map(value=>
      allCatalogGenres.find(gen=>gen.toLowerCase()===value.toLowerCase()) || value).join(",");
  }, [searchParams, allCatalogGenres]);

  const initialTags = useMemo(() => {
    const fromMultiple = searchParams.getAll("tag");
    const fromComma = searchParams.get("tags")?.split(",") || [];
    const raw = normalizeTags([...fromMultiple, ...fromComma].map((t) => t.trim()).filter(Boolean));
    if (raw.length === 0) return [];
    return raw.map((t) => allCatalogTags.find((ct) => ct.toLowerCase() === t.toLowerCase()) || t);
  }, [searchParams, allCatalogTags]);

  const initialFeatures = useMemo(() => {
    const fromMultiple = searchParams.getAll("feature");
    const fromComma = searchParams.get("features")?.split(",") || [];
    const raw = [...fromMultiple, ...fromComma].map((f) => f.trim()).filter(Boolean);
    if (raw.length === 0) return [];
    return raw.map((f) => allCatalogFeatures.find((cf) => cf.toLowerCase() === f.toLowerCase()) || f);
  }, [searchParams, allCatalogFeatures]);

  const [selectedGenre, setSelectedGenre] = useState<string>(() => initialGenre);
  const activeGenres = useMemo(()=>selectedGenre.split(",").filter(Boolean),[selectedGenre]);
  const [tagsOpen, setTagsOpen] = useState(() => initialTags.length > 0);
  const [selectedTags, setSelectedTags] = useState<string[]>(() => initialTags);
  const [featuresOpen, setFeaturesOpen] = useState(() => initialFeatures.length > 0);
  const [selectedFeatures, setSelectedFeatures] = useState<string[]>(() => initialFeatures);
  const { data: session } = useSession();
  const [excludeLibrary, setExcludeLibrary] = useState(false);
  const [librarySlugs, setLibrarySlugs] = useState<{ userId: string; slugs: string[] } | null>(null);
  const [libraryError, setLibraryError] = useState(false);
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId || !excludeLibrary) return;
    const controller = new AbortController();
    fetch("/api/library", { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error("Library unavailable"); return response.json(); })
      .then((data) => {
        if (controller.signal.aborted) return;
        const slugs = data.entries.map((entry: { gameSlug: string }) => entry.gameSlug);
        for (const builds of [data.savedEditionsByGame, data.installedEditionsByGame]) {
          for (const [game, editions] of Object.entries(builds || {})) {
            if (Array.isArray(editions)) for (const edition of editions) slugs.push(game + "/editions/" + edition);
          }
        }
        setLibrarySlugs({ userId, slugs });
        setLibraryError(false);
      })
      .catch(() => { if (!controller.signal.aborted) setLibraryError(true); });
    return () => controller.abort();
  }, [session?.user?.id, excludeLibrary]);
  const requestedSort = searchParams.get("sort");
  const pickedSort = requestedSort === "players" || requestedSort === "name" ||
    (requestedSort === "popular" && popular.length) ? requestedSort : undefined;
  const groupSize = redesign && noun === "game" && groupSizes.includes(Number(searchParams.get("players")))
    ? Number(searchParams.get("players")) : 0;
  const controllerOnly = redesign && searchParams.get("controller") === "1";
  const phone = device.isMobile;
  const sort: SortOption = pickedSort ?? (phone && popular.length ? "popular" : "name");
  const multiplayerOnly = searchParams.get("multiplayer") === "1";
  /** Only games with someone in them right now, per the shared live snapshot. */
  const hasPlayersOnly = searchParams.get("active") === "1";
  const catalog = noun === "edition" ? "editions" : "games";
  const [hwFilter, setHwFilter] = useState("");
  const [ratingData, setRatingData] = useState<{ key: string; ratings: Ratings } | null>(null);
  const [ratingMessage, setRatingMessage] = useState("");
  const profileKey = catalog + ":" + (session?.user?.id || "");
  const ratings = ratingData?.key === profileKey ? ratingData.ratings : null;
  const activeHwFilter = device.isMobile || !ratings ? "" : hwFilter;
  const needsRatings = !!hwFilter && !ratings && !device.isMobile;
  const skipFirstFilter = useRef(true);

  // Player counts can require a cold master-server fan-out. Let the catalog
  // paint first, then fill the badges and player filter from the shared snapshot.
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/launcher/live-stats", { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((stats) => {
        if (!stats || controller.signal.aborted || !Array.isArray(stats.byGame)) return;
        const counts: Record<string, number> = {};
        for (const game of stats.byGame) {
          if (typeof game.slug !== "string") continue;
          counts[game.slug] = Number(game.playingNow) || 0;
          for (const [slug, count] of Object.entries(game.editionPlayers || {})) {
            counts[game.slug + "/editions/" + slug] = Number(count) || 0;
          }
        }
        setPlayingNowBySlug(counts);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!needsRatings) return;
    const controller = new AbortController();
    fetch("/api/hardware/catalog?mode=" + catalog, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw Error();
        return response.json();
      })
      .then(data => {
        if (controller.signal.aborted) return;
        if (data.hasProfile && data.ratings) setRatingData({ key: profileKey, ratings: data.ratings });
        else { setHwFilter(""); setRatingMessage(profileHint); }
      })
      .catch(() => {
        if (!controller.signal.aborted) { setHwFilter(""); setRatingMessage(ratingError); }
      });
    return () => controller.abort();
  }, [catalog, profileKey, needsRatings]);

  const gamesBySlug = useMemo(() => new Map(games.map((g) => [g.slug, g])), [games]);

  /* Filter games based on current filter states (before genre split) */
  const baseFiltered = useMemo(() => {
    let list = games.slice();
    if (excludeLibrary && session?.user && librarySlugs?.userId === session.user.id && !libraryError) {
      const owned = new Set(librarySlugs.slugs);
      list = list.filter((game) => !owned.has(game.slug));
    }

    if (controllerOnly) list = list.filter(game => game.hasControllerSupport);
    if (groupSize) list = list.filter(game => fitsGroup(game,groupSize));

    // Each group narrows the previous group. Within it the selected alternatives are peers.
    if (selectedFeatures.length > 0) {
      const wanted = selectedFeatures.map((f) => f.toLowerCase());
      list = list.filter((g) => {
        const has = new Set(g.features.map((f) => f.toLowerCase()));
        return wanted.every((f) => has.has(f));
      });
    }

    if (selectedTags.length > 0) {
      const wanted = selectedTags.map((t) => t.toLowerCase());
      list = list.filter((g) => {
        const has = new Set(g.tags.map((t) => t.toLowerCase()));
        return redesign ? wanted.some(t=>has.has(t)) : wanted.every(t=>has.has(t));
      });
    }

    /*
     * The shared rule, not a local one. This filter used to test for the
     * literal substring "multiplayer", so a co-op-only game was multiplayer
     * everywhere on the site except here — hidden by the very filter meant to
     * surface it.
     */
    if (multiplayerOnly) {
      list = list.filter((g) => g.editionSlug ? g.editionParty : supportsMultiplayer(g));
    }

    /*
     * Reads the same 15-minute snapshot the cards show their counts from, so
     * the filter and the "N playing" on each card can never disagree. A slug
     * absent from the snapshot has nobody in it.
     */
    if (hasPlayersOnly) {
      list = list.filter((g) => (playingNowBySlug[g.slug] ?? 0) > 0);
    }

    if (activeHwFilter && ratings) {
      list = list.filter(g => matchesPerformance(activeHwFilter, ratings[g.slug]));
    }

    if (discoveryMode !== "ALL") {
      list = filterBySlugAccess(list, discoveryMode, tiers, g => g.parentGameSlug || g.slug);
    }

    list = filterGamesForPreference(list, mode, device.type);

    if (sort === "players") {
      list.sort(
        (a, b) => (playingNowBySlug[b.slug] ?? 0) - (playingNowBySlug[a.slug] ?? 0) || a.title.localeCompare(b.title)
      );
    } else if (sort === "popular") {
      const rank = new Map(popular.map((slug, index) => [slug, index]));
      const place = (slug: string) => rank.get(slug) ?? popular.length;
      list.sort((a, b) => place(a.slug) - place(b.slug)
        || (playingNowBySlug[b.slug] ?? 0) - (playingNowBySlug[a.slug] ?? 0) || a.title.localeCompare(b.title));
    } else {
      list.sort((a, b) => a.title.localeCompare(b.title));
    }

    return list;
  }, [
    games,
    controllerOnly,
    groupSize,
    excludeLibrary,
    librarySlugs,
    libraryError,
    session,
    redesign,
    selectedTags,
    selectedFeatures,
    multiplayerOnly,
    hasPlayersOnly,
    activeHwFilter,
    ratings,
    discoveryMode,
    tiers,
    mode,
    device.type,
    sort,
    popular,
    playingNowBySlug,
  ]);

  /* Derive available genres from games matching base filters */
  const allGenresWithCounts = useMemo(() => {
    const counts = gameCountsBy(baseFiltered, g => g.genres);
    for (const value of activeGenres) if (!counts.has(value)) counts.set(value,0);
    // Sort genres alphabetically
    return [...counts.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [baseFiltered,activeGenres]);

  /*
   * Tags available to pick, counted within the current results.
   *
   * Selected tags are always included even at zero, because a tag that
   * narrowed the list to nothing would otherwise vanish and leave no way to
   * undo it.
   */
  const allTagsWithCounts = useMemo(() => {
    const counts = gameCountsBy(baseFiltered, g => g.tags.filter(t => CANONICAL_TAGS.has(t)));
    // A tag already picked stays visible even at zero, or a filter that
    // narrowed the list to nothing would vanish with no way to undo it.
    for (const t of selectedTags) if (!counts.has(t)) counts.set(t, 0);
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [baseFiltered, selectedTags]);

  /*
   * Features, counted the same way and kept separate from tags.
   *
   * They answer different questions — a tag says what a game is like, a feature
   * says what it supports — and merging them into one list made "Co-op" and
   * "Roguelite" look like the same kind of choice.
   *
   * Features are still counted straight from the games, and that is safe here:
   * every feature the catalog uses is already in FEATURES, so there is no
   * off-vocabulary leak to filter out. Tags are the opposite case and are
   * restricted to CANONICAL_TAGS above. Counting keeps both honest either way
   * — a value with no matches in the current results is never offered.
   */
  const allFeaturesWithCounts = useMemo(() => {
    const counts = gameCountsBy(baseFiltered, g => g.features.filter(f => CANONICAL_FEATURES.has(f)));
    for (const f of selectedFeatures) if (!counts.has(f)) counts.set(f, 0);
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [baseFiltered, selectedFeatures]);

  const syncUrl = useCallback(
    (updates: { genre?: string; tags?: string[]; features?: string[]; quick?: Record<string,string | number | boolean> }) => {
      const g = updates.genre !== undefined ? updates.genre : selectedGenre;
      const t = updates.tags !== undefined ? updates.tags : selectedTags;
      const f = updates.features !== undefined ? updates.features : selectedFeatures;

      const params = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
      if (g) {
        params.set("genre", g);
        params.delete("genres");
      } else {
        params.delete("genre");
        params.delete("genres");
      }

      params.delete("tag");
      if (t.length > 0) {
        params.set("tags", t.join(","));
      } else {
        params.delete("tags");
      }

      params.delete("feature");
      if (f.length > 0) {
        params.set("features", f.join(","));
      } else {
        params.delete("features");
      }

      for (const [name,value] of Object.entries(updates.quick || {})) {
        if (value) params.set(name, value === true ? "1" : String(value));
        else params.delete(name);
      }
      const qs = params.toString();
      const nextUrl = qs ? `${pathname}?${qs}` : pathname;
      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", nextUrl + window.location.hash);
      }
    },
    [pathname, selectedGenre, selectedTags, selectedFeatures]
  );

  function handleSelectGenre(name: string) {
    const next = !name ? "" : !redesign ? (selectedGenre===name ? "" : name)
      : (activeGenres.includes(name) ? activeGenres.filter(v=>v!==name) : [...activeGenres,name]).join(",");
    setSelectedGenre(next);
    syncUrl({ genre: next });
  }

  function toggleFeature(name: string) {
    const next = selectedFeatures.includes(name)
      ? selectedFeatures.filter((f) => f !== name)
      : [...selectedFeatures, name];
    setSelectedFeatures(next);
    syncUrl({ features: next });
  }

  function clearFeatures() {
    setSelectedFeatures([]);
    syncUrl({ features: [] });
  }

  function toggleTag(name: string) {
    const next = selectedTags.includes(name)
      ? selectedTags.filter((t) => t !== name)
      : [...selectedTags, name];
    setSelectedTags(next);
    syncUrl({ tags: next });
  }

  function clearTags() {
    setSelectedTags([]);
    syncUrl({ tags: [] });
  }

  useEffect(() => {
    const handlePopState = () => {
      const sp = new URLSearchParams(window.location.search);
      const rawGenre = sp.get("genre") || sp.get("genres") || "";
      const matchedGenre = allCatalogGenres.find((gen) => gen.toLowerCase() === rawGenre.toLowerCase()) || rawGenre;
      setSelectedGenre(matchedGenre);

      const fromMultipleTags = sp.getAll("tag");
      const fromCommaTags = sp.get("tags")?.split(",") || [];
      const rawTags = normalizeTags([...fromMultipleTags, ...fromCommaTags].map((t) => t.trim()).filter(Boolean));
      const matchedTags = rawTags.map((t) => allCatalogTags.find((ct) => ct.toLowerCase() === t.toLowerCase()) || t);
      setSelectedTags(matchedTags);
      if (matchedTags.length > 0) setTagsOpen(true);

      const fromMultipleFeatures = sp.getAll("feature");
      const fromCommaFeatures = sp.get("features")?.split(",") || [];
      const rawFeatures = [...fromMultipleFeatures, ...fromCommaFeatures].map((f) => f.trim()).filter(Boolean);
      const matchedFeatures = rawFeatures.map((f) => allCatalogFeatures.find((cf) => cf.toLowerCase() === f.toLowerCase()) || f);
      setSelectedFeatures(matchedFeatures);
      if (matchedFeatures.length > 0) setFeaturesOpen(true);
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [allCatalogGenres, allCatalogTags, allCatalogFeatures]);

  /* Group games by genre */
  const genreSections = useMemo(() => {
    if (activeGenres.length>1) {
      const matching = baseFiltered.filter(g=>g.genres.some(name=>activeGenres.includes(name))).map(g=>gamesBySlug.get(g.slug)!).filter(Boolean);
      return matching.length ? [{ genre: activeGenres.join(" / "), games: matching }] : [];
    }
    const genresToRender = selectedGenre
      ? allGenresWithCounts.filter((g) => g.name === selectedGenre)
      : allGenresWithCounts;

    return genresToRender
      .map(({ name }) => {
        const matchingGames = baseFiltered
          .filter((g) => g.genres.includes(name as Genre))
          .map((g) => gamesBySlug.get(g.slug)!)
          .filter(Boolean);

        return {
          genre: name,
          games: matchingGames,
        };
      })
      .filter((section) => section.games.length > 0);
  }, [activeGenres, selectedGenre, allGenresWithCounts, baseFiltered, gamesBySlug]);

  /* Count total unique games currently displayed */
  const totalDisplayCount = useMemo(() => {
    if (!selectedGenre) {
      return catalogCount(baseFiltered);
    }
    return catalogCount(baseFiltered.filter((g) => g.genres.some(name=>activeGenres.includes(name))));
  }, [baseFiltered, activeGenres, selectedGenre]);

  useEffect(() => {
    if (skipFirstFilter.current) {
      skipFirstFilter.current = false;
      return;
    }
    const handle = window.setTimeout(() => {
      void track("filter_changed", {
        surface: "discover",
        filters: {
          genre: selectedGenre || undefined,
          sort,
          multiplayerOnly,
          hwFilter: activeHwFilter || undefined,
          compatibility: mode,
        },
      });
      if (activeHwFilter) {
        void track("runs_great_filter_used", { filter: activeHwFilter });
      }
    }, 400);
    return () => window.clearTimeout(handle);
  }, [
    selectedGenre,
    sort,
    multiplayerOnly,
    activeHwFilter,
    track,
    mode,
  ]);

  const animKey = `${mode}|${activeHwFilter}|${selectedGenre}|${sort}|${baseFiltered.map((g) => g.slug).join(",")}`;
  // Genre rows appear in batches as the reader scrolls; filters still cover
  // the whole catalog because genreSections is computed from every game.
  const { visible: visibleSections, sentinel: sectionSentinel } = useProgressiveList(genreSections, {
    initial: 4,
    step: 4,
    resetKey: animKey,
  });

  const clearHardware = () => { setHwFilter(""); setRatingMessage(""); };
  const chosen = [
    ...activeGenres.map(name => ({ label: name, remove: () => handleSelectGenre(name) })),
    ...selectedTags.map(name => ({ label: name, remove: () => toggleTag(name) })),
    ...selectedFeatures.map(name => ({ label: name, remove: () => toggleFeature(name) })),
  ];
  if (activeHwFilter) chosen.push({label: performanceOptions.find(([value]) => value === activeHwFilter)?.[1] || activeHwFilter, remove:clearHardware});
  if (groupSize) chosen.push({label: groupSize + " players",remove:()=>syncUrl({quick:{players:0}})});
  if (controllerOnly) chosen.push({label:"Controller",remove:()=>syncUrl({quick:{controller:false}})});
  if (multiplayerOnly) chosen.push({label:"Multiplayer",remove:()=>syncUrl({quick:{multiplayer:false}})});
  if (hasPlayersOnly) chosen.push({label:"Has players",remove:()=>syncUrl({quick:{active:false}})});
  if (excludeLibrary) chosen.push({label:"Exclude my library",remove:()=>setExcludeLibrary(false)});
  const plain = !chosen.length;
  // Rows can repeat across genres. Keep the global sort and include the
  // entire result set, including sections that have not scrolled into view.
  const eligible = useMemo(() => {
    const visible = new Set(genreSections.flatMap(section=>section.games.map(game=>game.slug)));
    return baseFiltered.filter(row=>visible.has(row.slug));
  }, [baseFiltered,genreSections]);
  const waiting = needsRatings || (excludeLibrary && (!session?.user || librarySlugs?.userId !== session.user.id || libraryError));
  const focusFilters = () => document.querySelector<HTMLButtonElement>(".pb-refine-bar button")?.focus({preventScroll:true});
  const shown = new Map(baseFiltered.map(game => [game.slug, game]));
  const pick = (slugs: string[]) => slugs.flatMap(slug => shown.get(slug) ?? []).slice(0, 12);
  const playable = mode === "all" ? baseFiltered.filter(game => isGameCompatible(game, device.type)) : [];
  const picks = phone && plain ? [
    { title: "Popular now", games: pick(popular) },
    { title: "Plays on this phone", games: playable.slice(0, 12) },
    { title: "New on PlayBound", games: pick(newest) },
  ].filter(row => row.games.length) : [];
  return (
    <>
    <div>
      <CatalogHeading mode={catalog} count={totalDisplayCount} />
      {intro}
    </div>
    <div className="discover-filters space-y-5">
      {redesign && <div className="pb-refine-bar">
        <button type="button" aria-controls="pb-refine" aria-expanded={refine} onClick={()=>setRefine(v=>!v)}>
          <SlidersHorizontal size={17} />
          Filters{chosen.length ? " ("+chosen.length+")" : ""}
        </button>
        <span>{chosen.length ? totalDisplayCount + " matching " + (totalDisplayCount === 1 ? noun : noun + "s") : phone ? "Genres, sorting and more" : "Genres, tags and features"}</span>
        {!!chosen.length && <button type="button" onClick={()=>{
          setSelectedGenre("");setSelectedTags([]);setSelectedFeatures([]);clearHardware();setExcludeLibrary(false);
          syncUrl({genre:"",tags:[],features:[],quick:{players:0,controller:false,multiplayer:false,active:false}});
          focusFilters();
        }}>Clear filters</button>}
        <DiscoveryPick games={waiting ? [] : eligible} groupSize={groupSize} playing={playingNowBySlug}
          scope={JSON.stringify([catalog,sort,searchParams.toString(),activeHwFilter,excludeLibrary,session?.user?.id,mode,discoveryMode])}/>
      </div>}
      {redesign && chosen.length > 0 && <div className="pb-active-filters" role="group" aria-label="Active filters">
        {chosen.map(({label,remove},i)=><button type="button" key={label+i} aria-label={"Remove "+label}
          onClick={()=>{remove();focusFilters();}}>{label}</button>)}
      </div>}
      <div id="pb-refine" className="space-y-4" hidden={redesign && !refine}>
      {/* ── 1. Genre Quick-Select Buttons (Pills with count below) ──── */}
      <div className="new-mobile-genre">
        <span id="discover-genre-label">Genre</span>
        <PremiumSelect aria-labelledby="discover-genre-label" value={selectedGenre} onChange={(event) => handleSelectGenre(event.target.value)}>
          <option value="">All genres ({countGames(baseFiltered)})</option>
          {allGenresWithCounts.map(({name,count}) => <option key={name} value={name}>{name} ({count})</option>)}
        </PremiumSelect>
      </div>
      <div className="new-desktop-genres -mx-1 flex flex-wrap items-center gap-2 px-1 py-1">
        <button
          type="button"
          aria-pressed={!selectedGenre} onClick={() => handleSelectGenre("")}
          className={cn(
            "shrink-0 flex flex-col items-center justify-center rounded-xl px-4 py-2 text-sm font-bold transition-all duration-150 border leading-tight min-w-[70px]",
            selectedGenre === ""
              ? "border-primary bg-primary text-primary-foreground shadow-md shadow-primary/25"
              : "border-border/70 bg-secondary/50 text-foreground hover:border-border hover:bg-secondary/80"
          )}
        >
          <span>All</span>
          <span
            className={cn(
              "text-xs font-semibold tabular-nums mt-0.5 md:text-[11px]",
              selectedGenre === ""
                ? "text-primary-foreground/80"
                : "text-muted-foreground"
            )}
          >
            {countGames(baseFiltered)}
          </span>
        </button>

        {allGenresWithCounts.map(({ name, count }) => {
          const isSelected = activeGenres.includes(name);
          return (
            <button
              key={name}
              type="button"
              aria-pressed={isSelected} onClick={() => handleSelectGenre(name)}
              className={cn(
                "shrink-0 flex flex-col items-center justify-center rounded-xl px-4 py-2 text-sm font-bold transition-all duration-150 border leading-tight min-w-[70px]",
                isSelected
                  ? "border-primary bg-primary text-primary-foreground shadow-md shadow-primary/25"
                  : "border-border/70 bg-secondary/50 text-foreground hover:border-border hover:bg-secondary/80"
              )}
            >
              <span>{name}</span>
              <span
                className={cn(
                  "text-xs font-semibold tabular-nums mt-0.5 md:text-[11px]",
                  isSelected
                    ? "text-primary-foreground/80"
                    : "text-muted-foreground"
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* ── 1b. Tags and Features, on the same line, opening into the space below ── */}
      {(allTagsWithCounts.length > 0 || allFeaturesWithCounts.length > 0) && (
        <div className="pb-secondary-filters space-y-2">
          <div className="flex items-center gap-4">
            {allTagsWithCounts.length > 0 && (
              <button
                type="button"
                onClick={() => setTagsOpen((v) => !v)}
                aria-expanded={tagsOpen}
                className="inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-sm font-bold text-muted-foreground transition-colors hover:text-foreground"
              >
                <span
                  className={cn("inline-block transition-transform duration-150", tagsOpen && "rotate-90")}
                  aria-hidden
                >
                  <ChevronRight className="size-3.5" />
                </span>
                Tags
                {selectedTags.length > 0 && (
                  <span className="rounded-full bg-primary px-1.5 py-0.5 text-xs font-bold text-primary-foreground tabular-nums md:text-[11px]">
                    {selectedTags.length}
                  </span>
                )}
              </button>
            )}

            {allFeaturesWithCounts.length > 0 && (
              <button
                type="button"
                onClick={() => setFeaturesOpen((v) => !v)}
                aria-expanded={featuresOpen}
                className="inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-sm font-bold text-muted-foreground transition-colors hover:text-foreground"
              >
                <span
                  className={cn("inline-block transition-transform duration-150", featuresOpen && "rotate-90")}
                  aria-hidden
                >
                  <ChevronRight className="size-3.5" />
                </span>
                Features
                {selectedFeatures.length > 0 && (
                  <span className="rounded-full bg-primary px-1.5 py-0.5 text-xs font-bold text-primary-foreground tabular-nums md:text-[11px]">
                    {selectedFeatures.length}
                  </span>
                )}
              </button>
            )}
          </div>

          {tagsOpen && (
            <ChipGrid
              items={allTagsWithCounts}
              selected={selectedTags}
              onPick={toggleTag}
              onClear={clearTags}
              clearLabel="Clear Tags"
            />
          )}

          {featuresOpen && (
            <ChipGrid
              items={allFeaturesWithCounts}
              selected={selectedFeatures}
              onPick={toggleFeature}
              onClear={clearFeatures}
              clearLabel="Clear Features"
            />
          )}
        </div>
      )}

      {redesign && <button type="button" className="rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground" onClick={()=>{setRefine(false);document.querySelector<HTMLButtonElement>(".pb-refine-bar button")?.focus()}}>Show {totalDisplayCount} {totalDisplayCount===1?noun:noun+"s"}</button>}
      </div>
      {/* ── 2. Unified Filter Rows (Stacked in 2 Rows) ── */}
      <div className={(redesign && !refine ? "phone-hide " : "")+"relative z-30 flex flex-col gap-2.5 rounded-xl border border-border/70 bg-card/60 p-3 backdrop-blur-sm"}>
        {/* Row 1: Sort and performance */}
        <div className="flex flex-wrap items-center justify-between gap-3.5">
          <div className="flex flex-wrap items-center gap-3.5">
            {/* Sort Dropdown with separate label */}
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-muted-foreground whitespace-nowrap md:text-xs">
                Sort:
              </span>
              <PremiumSelect
                value={sort}
                onChange={(e) => syncUrl({quick:{sort:e.target.value}})}
                className="!w-auto h-9 min-w-[130px] rounded-lg border border-border/80 bg-secondary/50 px-2.5 text-sm font-semibold outline-none transition-colors hover:border-border focus:border-ring md:h-8 md:text-xs"
              >
                {popular.length > 0 && <option value="popular">Popular First</option>}
                <option value="name">Name (A-Z)</option>
                <option value="players">Most Players</option>
              </PremiumSelect>
            </div>

            <div className="hidden flex-wrap items-center gap-2 md:flex">
              <span className="text-xs font-bold text-muted-foreground whitespace-nowrap">{performanceLabel}</span>
              <PremiumSelect
                aria-label={performanceLabel}
                value={hwFilter}
                onChange={e => { setRatingMessage(""); setHwFilter(e.target.value); }}
                className="!w-auto h-8 min-w-[225px] rounded-lg border border-border/80 bg-secondary/50 px-2.5 text-xs font-semibold outline-none transition-colors hover:border-border focus:border-ring"
              >
                {performanceOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </PremiumSelect>
              {(needsRatings || ratingMessage) && <span role="status" className="text-xs text-muted-foreground">
                {needsRatings ? "Checking your PC…" : ratingMessage}
              </span>}
            </div>
          </div>
        </div>

        {/* Row 2: Secondary Checkbox Filters */}
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 border-t border-border/40 pt-2 pl-0.5">
          <Checkbox
            checked={multiplayerOnly}
            onCheckedChange={value=>syncUrl({quick:{multiplayer:value}})}
            label="Multiplayer"
          />
          <Checkbox
            checked={hasPlayersOnly}
            onCheckedChange={value=>syncUrl({quick:{active:value}})}
            label="Has Players"
          />
          {redesign && <Checkbox checked={controllerOnly} label="Controller" onCheckedChange={value=>syncUrl({quick:{controller:value}})} />}
          {redesign && noun==="game" && <div className="flex items-center gap-2 text-xs font-bold">
            <span>Party size</span>
            <PremiumSelect aria-label="Party size" value={String(groupSize)} onChange={e=>syncUrl({quick:{players:Number(e.target.value)}})}
              className="h-9 rounded-lg border border-border bg-secondary px-2">
              <option value="0">Any size</option>
              {groupSizes.map(n=><option key={n} value={n}>{n} players</option>)}
            </PremiumSelect>
          </div>}
          <div className="preview-only">
            <Checkbox
              checked={excludeLibrary}
              onCheckedChange={checked => {
                setLibrarySlugs(null);
                setLibraryError(false);
                setExcludeLibrary(checked);
              }}
              disabled={!session?.user}
              label="Exclude my library"
              description={!session?.user ? "Sign in to use this filter." : undefined}
            />
          </div>
        </div>
        {excludeLibrary && (!librarySlugs || libraryError) && (
          <div className="preview-only pl-0.5 text-xs text-muted-foreground">
            {!librarySlugs && !libraryError && <p role="status">Loading your library…</p>}
            {libraryError && <p role="alert">Could not load your library. Showing all games. Uncheck and retry.</p>}
          </div>
        )}
      </div>

      {/* ── 3. Genre Game Rows ─────────────────────────────────── */}
      {genreSections.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border/80 p-12 text-center">
          <p className="text-base font-semibold text-foreground">No {noun}s match your filters</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Try adjusting your sorting, hardware preference, or category filters.
          </p>
        </div>
      ) : (
        <CompatibleGamesFade animKey={animKey}>
          <div className="space-y-8">
            {picks.map(row => <GenreGameRow key={row.title} genre={row.title} games={row.games} playingNowBySlug={playingNowBySlug} layout="carousel" />)}
            {visibleSections.map(({ genre, games: rowGames }) => (
              <div key={genre} className="cv-row">
                <GenreGameRow
                  genre={genre}
                  games={rowGames}
                  playingNowBySlug={playingNowBySlug}
                  layout={selectedGenre && selectedTags.length === 0 && selectedFeatures.length === 0 ? "grid" : "carousel"}
                />
              </div>
            ))}
          </div>
          {sectionSentinel}
        </CompatibleGamesFade>
      )}
    </div>
    </>
  );
}

/**
 * Grid of clickable filter chips with counts.
 */
function ChipGrid({
  items,
  selected,
  onPick,
  onClear,
  clearLabel = "Clear",
}: {
  items: { name: string; count: number }[];
  selected: string[];
  onPick: (name: string) => void;
  onClear: () => void;
  clearLabel?: string;
}) {
  if (items.length === 0) return null;
  return (
    <div className="-mx-1 flex flex-wrap items-center gap-2 px-1">
      {items.map(({ name, count }) => {
        const isSelected = selected.includes(name);
        return (
          <button
            key={name}
            type="button"
            onClick={() => onPick(name)}
            aria-pressed={isSelected}
            className={cn(
              "shrink-0 rounded-xl border px-3.5 py-2 text-sm font-semibold transition-colors",
              isSelected
                ? "border-primary bg-primary text-primary-foreground shadow-sm shadow-primary/20"
                : "border-border/70 bg-secondary/50 text-foreground hover:border-border hover:bg-secondary/80"
            )}
          >
            {name}
            <span
              className={cn(
                "ml-2 tabular-nums",
                isSelected ? "text-primary-foreground/75" : "text-muted-foreground"
              )}
            >
              {count}
            </span>
          </button>
        );
      })}
      {selected.length > 0 && (
        <button
          type="button"
          onClick={onClear}
          className="shrink-0 rounded-xl px-3 py-2 text-sm font-bold text-primary hover:underline"
        >
          {clearLabel}
        </button>
      )}
    </div>
  );
}
