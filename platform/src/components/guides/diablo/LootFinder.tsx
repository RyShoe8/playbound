"use client";

import Image from "next/image";
import { useLayoutEffect, useRef, useState } from "react";
import type { GuidePrice } from "@/lib/guides";
import { GuideIcon, type GuideIconName } from "../GuideIcon";
import { GuideLink } from "../GuideLink";
import { GuideMedia } from "../GuideMedia";
import { Globe } from "./Globe";
import { CRAVINGS, LOOT_GAMES, LOOT_KEYS, matchScore, ratingsFor, type LootGame, type LootKey } from "./lootGames";

const GLOBES: { icon: GuideIconName; accent: string; colors: readonly [string, string] }[] = [
  { icon: "multiplayer", accent: "#e0382f", colors: ["#ff6a4d", "#7d0f12"] },
  { icon: "bag", accent: "#f0b43c", colors: ["#ffd66b", "#8a5410"] },
  { icon: "friends", accent: "#3b7df0", colors: ["#74b4ff", "#12327f"] },
  { icon: "coins", accent: "#3fbf77", colors: ["#7df0a8", "#0f5c37"] },
];
const FILTERS = [["free", "Free games only"], ["offline", "Plays offline"], ["here", "On PlayBound now"]] as const;
type Filter = (typeof FILTERS)[number][0];

const dollars = (cents: number) => (cents === 0 ? "Free" : `$${cents % 100 ? (cents / 100).toFixed(2) : cents / 100}`);

/** Four globes to fill, and ten games that re-rank to match. */
export function LootFinder({ prices }: { prices: Record<LootKey, GuidePrice> }) {
  const [wanted, setWanted] = useState([4, 4, 2, 3]);
  const [filters, setFilters] = useState<Record<Filter, boolean>>({ free: false, offline: false, here: false });
  const [picked, setPicked] = useState<LootKey | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const tops = useRef(new Map<string, number>());

  const games: Record<LootKey, LootGame> = LOOT_GAMES;
  const score = (key: LootKey) => matchScore(ratingsFor(games[key], prices[key].cents), wanted);
  const reason = (key: LootKey, globe: number) => {
    const { cents, was } = prices[key];
    if (globe < 3) return games[key].why[globe]!;
    if (cents === 0) return games[key].why[3] ?? "Free";
    return was ? `${dollars(cents)} on sale, usually ${dollars(was)}` : `${dollars(cents)}, paid once`;
  };
  const ranked = LOOT_KEYS.filter(
    (key) =>
      (!filters.free || prices[key].cents === 0) &&
      (!filters.offline || games[key].offline) &&
      (!filters.here || games[key].slug)
  ).sort((a, b) => score(b) - score(a));
  const best = ranked[0];
  const showing = picked && ranked.includes(picked) ? picked : best;
  const byThirst = [0, 1, 2, 3].sort((a, b) => wanted[b] - wanted[a]);
  const order = ranked.join();

  // Rows slide from where they were to where they now rank.
  useLayoutEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const row of list.current?.children ?? []) {
      const { game } = (row as HTMLElement).dataset;
      if (!game) continue;
      const top = (row as HTMLElement).offsetTop;
      const before = tops.current.get(game);
      tops.current.set(game, top);
      if (calm || before === undefined || before === top) continue;
      row.animate([{ transform: `translateY(${before - top}px)` }, { transform: "none" }], {
        duration: 420,
        easing: "cubic-bezier(.2,.9,.3,1)",
      });
    }
  }, [order]);

  function pour(globe: number, level: number) {
    if (wanted[globe] === level) return;
    setWanted(wanted.map((old, i) => (i === globe ? level : old)));
    setPicked(null);
  }
  const globe = (i: number) => (
    <Globe key={CRAVINGS[i]} label={CRAVINGS[i]} phase={i * 2} {...GLOBES[i]} value={wanted[i]} onChange={(level) => pour(i, level)} />
  );

  return (
    <section className="hud" id="globes">
      <div className="wrap">
        <div className="in">
          {globe(0)}
          {globe(1)}
          <div className="plate" aria-live="polite">
            {!wanted.some(Boolean) ? (
              <><p>All four globes are empty.</p><b>Nothing?</b><p>Pour something in and we’ll get to work.</p></>
            ) : best ? (
              <><p>Your best match</p><b>{games[best].title}</b><p>{reason(best, byThirst[0])}.</p></>
            ) : (
              <><b>No match</b><p>Turn off a filter.</p></>
            )}
          </div>
          {globe(2)}
          {globe(3)}
        </div>
        <div className="tog">
          {FILTERS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={filters[key]} onClick={() => setFilters({ ...filters, [key]: !filters[key] })}>
              {label}
            </button>
          ))}
        </div>
        <div className="loot">
          {showing ? (
            <LootPanel game={games[showing]} price={prices[showing]} reasons={byThirst.map((i) => [GLOBES[i].icon, reason(showing, i)])} />
          ) : null}
          <ol className="rank" ref={list}>
            {ranked.map((key) => (
              <li key={key} data-game={key}>
                <button type="button" aria-pressed={key === showing} onClick={() => setPicked(key)}>
                  <Image src={`/guides/img/${games[key].images[0]}.webp`} alt={games[key].title + " preview"} width={184} height={132} />
                  <span>{games[key].title}<small>{dollars(prices[key].cents)}{games[key].slug ? ", on PlayBound" : ""}</small></span>
                  <span className="pc">{score(key)}%</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
        <p className="src" style={{ marginTop: "18px" }}>
          Match scores weigh each game’s combat, loot, group play and price by how full you make each globe. We
          set those ratings from published features, not a side-by-side test.
        </p>
      </div>
    </section>
  );
}

function LootPanel({ game, price, reasons }: { game: LootGame; price: GuidePrice; reasons: [GuideIconName, string][] }) {
  const cost = price.was ? `${dollars(price.cents)} on sale, usually ${dollars(price.was)}` : dollars(price.cents);
  return (
    <article className="win">
      <GuideMedia key={game.title} images={game.images} alt={game.title} video={game.video} youtube={game.youtube} pixelated={game.pixelated} />
      <div className="b">
        <h2>{game.title}</h2>
        <p className="sub">{cost}. {game.details}</p>
        <ul className="aff">
          {reasons.map(([icon, text]) => <li key={icon}><GuideIcon name={icon} /><span>{text}</span></li>)}
          <li className="bad"><GuideIcon name="alert" /><span>{game.catch}</span></li>
        </ul>
        <div className="row">
          {game.slug ? (
            <GuideLink className="btn go" href={`/games/${game.slug}`}>
              <GuideIcon name={price.cents ? "cart" : "download"} />
              {price.cents ? `Get it for ${dollars(price.cents)}` : "Install free"}
            </GuideLink>
          ) : (
            <GuideLink className="btn go" href={`https://store.steampowered.com/app/${game.steam}/`}>
              <GuideIcon name="external" />See it on Steam{price.cents ? ` for ${dollars(price.cents)}` : ""}
            </GuideLink>
          )}
          {game.party ? <GuideLink className="btn" href={`/friends?game=${game.slug}`}><GuideIcon name="friends" />Start a party</GuideLink> : null}
          {game.host ? <GuideLink className="btn" href={`/hosting/${game.slug}`}><GuideIcon name="servers" />Host a server</GuideLink> : null}
        </div>
      </div>
    </article>
  );
}
