"use client";

import Link from "next/link";
import Image from "next/image";
import { tierFor } from "@/lib/access/tierMap";
import { formatCents, gameRequiresPurchase, isBaseGameRequirement } from "@/lib/access/resolver";
import { useState } from "react";
import { useAccessTiers, useGameTier } from "@/components/AccessTiersProvider";
import { accessPriceLabel } from "@/lib/access/discoveryMode";
import { useLibraryPriceLabel } from "@/hooks/useLibraryMembership";
import { multiPassPublic } from "@/lib/multiPass/visibility";
import { PlayCta } from "@/components/GameCard";
import { GameArt } from "@/components/GameArt";
import { useIncompatibilityLabel } from "@/components/compatibility/useFilteredGames";
import { heroMediaItems } from "@/lib/mediaEmbed";
import { GameHeroMedia } from "@/components/GameHeroMedia";
import { sizeLabel } from "@/lib/seo";
import type { GuideGame } from "./catalog";
import { GuideMedia } from "./GuideMedia";
import { GuideIcon } from "./GuideIcon";

export function Price({ game }: { game: GuideGame }) {
  const tier = useGameTier(game.slug);
  const price = game.multiPassExclusive
    ? multiPassPublic
      ? "Multi Pass"
      : "Exclusive"
    : tier.tier === "FREE" && gameRequiresPurchase(game.access)
      ? "PAID"
      : accessPriceLabel(tier.fromPriceCents, tier.tier, tier.priceSource);
  return <>{useLibraryPriceLabel(price, game.slug)}</>;
}

export function Backdrop({
  game,
  className = "",
  priority = false,
}: {
  game: GuideGame;
  className?: string;
  priority?: boolean;
}) {
  return (
    <div className={`scenery ${className}`}>
      <GameArt
        game={game}
        showTitle={false}
        className="poster"
        sizes={priority ? "100vw" : "(max-width:800px) 100vw, 45vw"}
      />
      {game.screenshots.length > 0 && (
        <GuideMedia
          catalog
          key={game.slug}
          images={game.screenshots}
          alt={`Gameplay from ${game.title}`}
          priority={priority}
          sizes={priority ? "100vw" : "(max-width:800px) 100vw, 45vw"}
          quiet
        />
      )}
    </div>
  );
}

function Footage({ game }: { game: GuideGame }) {
  const [open, setOpen] = useState(false);
  const items = heroMediaItems(game.videos, game.screenshots);
  return (
    <div className="footage">
      {open ? (
        <GameHeroMedia title={game.title} items={items} cover={game.coverImage} />
      ) : (
        <div className="still">
          <Backdrop game={game} />
          {items.length > 0 && (
            <button
              type="button"
              className="watch"
              onClick={() => setOpen(true)}
              aria-label={`View ${game.title} media`}
            >
              {game.videos?.length ? "▶  Watch trailer" : "View screenshots"}
            </button>
          )}
        </div>
      )}
      {open && (
        <button type="button" className="btn" onClick={() => setOpen(false)}>
          Close media
        </button>
      )}
    </div>
  );
}

export function Actions({ game }: { game: GuideGame }) {
  return (
    <div className="row game-actions">
      {!game.multiPassExclusive && (
        <div className="launch">
          <PlayCta game={game} />
        </div>
      )}
      <Link className="btn" href={`/games/${game.slug}`}>
        Game details
      </Link>
      {game.partyLaunchable && (
        <Link className="btn" href={`/friends?game=${game.slug}`}>
          <GuideIcon name="friends" />
          Start a party
        </Link>
      )}
    </div>
  );
}

export function GamePanel({
  game,
  index,
  pitch,
  difference,
  subject,
  featured,
}: {
  game: GuideGame;
  index: number;
  pitch?: string;
  difference?: string;
  subject?: string;
  featured?: boolean;
}) {
  const badge = useIncompatibilityLabel(game);
  return (
    <article className="game-story" id={`pick-${game.slug}`}>
      <Footage game={game} />
      <div>
        <div className="kicker">
          {featured ? "Our pick" : String(index + 1).padStart(2, "0")} &nbsp; / &nbsp;{" "}
          {game.genres.slice(0, 2).join(" · ")}
        </div>
        <h3>
          <Link href={`/games/${game.slug}`}>{game.title}</Link>
        </h3>
        <p>{pitch || game.hook}</p>
        {difference && (
          <p>
            <strong>What changes{subject ? ` from ${subject}` : ""}? </strong>
            {difference}
          </p>
        )}
        <dl>
          <dt>To play</dt>
          <dd>
            <Price game={game} />
            {game.sizeMB > 0 && <> · {sizeLabel(game.sizeMB)}</>}
          </dd>
          {isBaseGameRequirement(game.access) && (
            <>
              <dt>Requires</dt>
              <dd>Owned base game files</dd>
            </>
          )}
          <dt>Runs on</dt>
          <dd>
            {game.platforms.join(", ")} {badge && <strong> · {badge}</strong>}
          </dd>
          {game.maxPlayers && game.maxPlayers > 0 ? (
            <>
              <dt>Players</dt>
              <dd>{game.maxPlayers === 1 ? "Solo" : `Up to ${game.maxPlayers}`}</dd>
            </>
          ) : null}
          {game.players > 0 && (
            <>
              <dt>Playing now</dt>
              <dd>{game.players.toLocaleString("en-US")}</dd>
            </>
          )}
          {game.bestFor && (
            <>
              <dt>Best for</dt>
              <dd>{game.bestFor}</dd>
            </>
          )}
          {game.notFor && (
            <>
              <dt>Skip if</dt>
              <dd>{game.notFor}</dd>
            </>
          )}
        </dl>
        {game.verdict && game.verdict !== game.hook && <blockquote>{game.verdict}</blockquote>}
        <Actions game={game} />
        <details>
          <summary>Installation and requirements</summary>
          {game.min && <p>{game.min}</p>}
          <p>
            {game.license} · <Link href={`/games/${game.slug}?tab=install`}>How to install</Link>
          </p>
        </details>
      </div>
    </article>
  );
}

const faces = ["fox", "robot", "ghost", "frog", "penguin", "cat", "wizard", "bear"];

function CopyCost({ games }: { games: GuideGame[] }) {
  const tiers = useAccessTiers();
  const [copies, setCopies] = useState(2);
  // Unknown prices, resale listings and subscriptions cannot be multiplied
  // as if the store had an unlimited supply at a fixed price.
  const offers = games.flatMap((game) => {
    const tier = tierFor(tiers, game.slug);
    if (game.multiPassExclusive || tier.priceSource || isBaseGameRequirement(game.access)) return [];
    if (tier.tier === "FREE" && !gameRequiresPurchase(game.access)) return [{ game, cents: 0 }];
    if (!tier.fromPriceCents || tier.requires.length > 1) return [];
    return [{ game, cents: tier.fromPriceCents }];
  });
  if (!offers.some((offer) => offer.cents > 0)) return null;
  return (
    <section className="downloads">
      <h3>Buying for a group?</h3>
      <label>
        Copies to buy <strong>{copies}</strong>
        <input
          type="range"
          min="1"
          max={faces.length}
          value={copies}
          onChange={(e) => setCopies(e.target.valueAsNumber)}
        />
      </label>
      <div className="copy-faces" aria-hidden="true">
        {faces.slice(0, copies).map((face) => (
          <Image key={face} alt={`${face} avatar`} src={`/guides/faces/${face}.svg`} width={48} height={48} />
        ))}
      </div>
      <div aria-live="polite">
        {offers.map(({ game, cents }) => (
          <div className="lane" key={game.slug}>
            <strong>{game.title}</strong>
            <span>
              {cents ? `${copies} × ${formatCents(cents)} = ` : ""}
              <strong>{formatCents(copies * cents)}</strong>
            </span>
          </div>
        ))}
      </div>
      <p className="src">
        Estimated cost for separate copies at tracked prices, before tax. This counts purchases, not multiplayer
        slots.
      </p>
    </section>
  );
}

export function SetupPlanner({ games }: { games: GuideGame[] }) {
  return (
    <>
      <DownloadRace games={games} />
      <CopyCost games={games} />
    </>
  );
}

function DownloadRace({ games }: { games: GuideGame[] }) {
  const [speed, setSpeed] = useState(50);
  const sized = games.filter((g) => g.sizeMB > 0);
  const largest = Math.max(...sized.map((g) => g.sizeMB));
  if (!sized.length) return null;
  return (
    <div className="downloads">
      <h3>How long until you can play?</h3>
      <label>
        Download speed <strong>{speed} Mbps</strong>
        <input
          aria-valuetext={`${speed} megabits per second`}
          type="range"
          min="5"
          max="500"
          step="5"
          value={speed}
          onChange={(e) => setSpeed(e.target.valueAsNumber)}
        />
      </label>
      {sized.map((g) => {
        const seconds = Math.ceil((g.sizeMB * 8) / speed);
        return (
          <div className="lane" key={g.slug}>
            <strong>{g.title}</strong>
            <span>
              {sizeLabel(g.sizeMB)} · {seconds < 60 ? `${seconds} sec` : `${Math.ceil(seconds / 60)} min`}
            </span>
            <div>
              <i style={{ width: `${(100 * g.sizeMB) / largest}%` }} />
            </div>
          </div>
        );
      })}
      <p className="src">
        Estimated transfer times at a steady speed, before installation or updates. Only games with known download
        sizes appear here.
      </p>
    </div>
  );
}

export function Facts({ games }: { games: GuideGame[] }) {
  return (
    <div className="facts">
      <table>
        <caption className="sr-only">Game requirements and prices</caption>
        <thead>
          <tr>
            {["Game", "Price", "Genre", "Download", "Platforms", "License"].map((key) => (
              <th key={key} scope="col">
                {key}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {games.map((game) => (
            <tr key={game.slug}>
              <th scope="row">
                <a href={`#pick-${game.slug}`}>{game.title}</a>
              </th>
              <td>
                <Price game={game} />
              </td>
              <td>{game.genres.slice(0, 2).join(", ")}</td>
              <td>{game.sizeMB > 0 ? sizeLabel(game.sizeMB) : "Unknown"}</td>
              <td>{game.platforms.join(", ")}</td>
              <td>{game.license}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
