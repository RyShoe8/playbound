"use client";

import Link from "next/link";
import { useState } from "react";
import { GameArt } from "@/components/GameArt";
import type { GuideCover } from "./catalog";
import { GuideIcon } from "./GuideIcon";

export type ShelfItem = {
  slug: string;
  title: string;
  summary: string;
  keys: string[];
  tag?: string;
  aliases?: string[];
};

export function GuideShelf({
  items,
  covers,
  group,
}: {
  items: ShelfItem[];
  covers: Record<string, GuideCover>;
  group: "compare" | "collections" | "alternatives";
}) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLocaleLowerCase("en-US");
  const found = items.filter((item) =>
    [item.title, item.summary, ...(item.aliases ?? []), ...item.keys.map((k) => covers[k]?.title)]
      .join(" ")
      .toLocaleLowerCase("en-US")
      .includes(term),
  );
  return (
    <>
      <div className="lookup">
        <label>
          <GuideIcon name="library" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by game or guide"
            aria-label="Search by game or guide"
          />
        </label>
        <strong aria-live="polite">
          {found.length} {found.length === 1 ? "guide" : "guides"}
        </strong>
      </div>
      {found.length === 0 && (
        <p>
          No matching guides.{" "}
          <button className="btn" onClick={() => setSearch("")}>
            Clear search
          </button>
        </p>
      )}
      <ul className="covers">
        {found.map((item) => {
          const art = item.keys
            .map((k) => covers[k])
            .filter(Boolean)
            .slice(0, group === "compare" ? 2 : 1);
          return (
            <li key={item.slug}>
              <Link prefetch={false} href={`/${group}/${item.slug}`}>
                <div className="jacket">
                  {art.map((game) => (
                    <GameArt game={game} key={game.slug} className="cover" showTitle={false} />
                  ))}
                  {art.length === 2 && <span>vs</span>}
                </div>
                <div className="blurb">
                  {item.tag && <div className="kicker">{item.tag}</div>}
                  <h2>{item.title}</h2>
                  <p>{item.summary}</p>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
