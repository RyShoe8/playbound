"use client";

import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import { CoverImage } from "@/components/CoverImage";
import { Play, Search } from "@/components/icons";
import type { EnhancementSummary } from "@/lib/launcherEnhancements";
import styles from "./story.module.css";
import css from "./launcher.module.css";

const chapters = [
  { label: "Library", src: "shelf", alt: "The launcher’s cover view with installed games, filters and the Add games menu",
    title: "Give the games you own a home.",
    text: "Open Add games to scan for existing installations. Link a folder, pick an edition and keep the original build alongside a community version." },
  { label: "Cloud saves", src: "backups", alt: "OpenTTD with two dated backups and the choice to upload the local save or use the cloud copy",
    title: "Pick up the right save.",
    text: "Last night’s railway is on your laptop. Today you’re at your desk. For supported games, compare local and cloud saves and choose which copy to keep." },
  { label: "Events", src: "events", alt: "The launcher’s campaign browser with Dead Letter, Northline and Keep the core alive",
    title: "Give the group a reason to come back.",
    text: "Open Events to pick a campaign. Each card shows the game, group size and map count. Read the first briefing together, then come back for the next chapter." },
];

export function LauncherFilm() {
  return <figure className={styles.screen}>
    <video controls playsInline muted preload="none" poster="/products/desktop.webp" width="1440" height="900"
      aria-label="Silent launcher tour through the library, OpenTTD save backups, a Xonotic party and campaign selection">
      <source src="/products/launcher.mp4" type="video/mp4" />
    </video>
    <figcaption><span><Play size={18}/> Inside the desktop launcher</span><time dateTime="PT16S">0:16</time></figcaption>
  </figure>;
}

export function LauncherTour() {
  const [active, select] = useState(0);
  const current = chapters[active];
  return <section className={styles.chapter} data-flip>
    <div className={styles.prose}>
      <p className={styles.kicker}>Inside the launcher</p>
      <h2>{current.title}</h2>
      <p aria-live="polite">{current.text}</p>
      <div className={styles.switches+" mt-6"} role="group" aria-label="Explore launcher screens">
        {chapters.map(({label}, i) => <button key={label} type="button" aria-pressed={i === active} onClick={()=>select(i)}>{label}</button>)}
      </div>
    </div>
    <div className={styles.art}>
      <Image className={styles.shot} src={"/products/"+current.src+".webp"} alt={current.alt} width={1440} height={900} sizes="(max-width:860px) 95vw, 54vw"/>
    </div>
  </section>;
}

export function Enhancements({ features, games }: {
  features: (Omit<EnhancementSummary, "examples"> & { slugs: string[] })[];
  games: { slug: string; title: string; cover?: string; install?: string }[];
}) {
  const [query, search] = useState("");
  const [selected, choose] = useState("");
  const [limit, show] = useState(6);
  const term = query.toLowerCase().trim();
  const feature = features.find(f => f.key === selected);
  const matches = new Set(feature?.slugs);
  const results = games.filter(g => (!feature || matches.has(g.slug)) && g.title.toLowerCase().includes(term));
  return <section id="explore-launcher" className={styles.section}>
    <h2>Find your game</h2>
    <div className={css.explorer}>
      <label className={css.pick}>
        <span>Explore a feature</span>
        <select value={selected} onChange={e=>{choose(e.target.value);show(6);}}>
          <option value="">All supported games</option>
          {features.map(f=><option key={f.key} value={f.key}>{f.title} ({f.count})</option>)}
        </select>
      </label>
      <label className={css.pick}>
        <span>Find a game</span>
        <span className={css.search}><Search size={19}/><input type="search" value={query} onChange={e=>{search(e.target.value);show(6);}} placeholder="Search by title" /></span>
      </label>
      <div className={css.feature} aria-live="polite">
        <p>{feature?.pitch ?? "Select a game for setup details. Install opens your desktop launcher."}</p>
        <strong>{results.length} {results.length===1?"game":"games"}</strong>
      </div>
      <ul className={css.results} aria-label="Matching games">
        {results.slice(0,limit).map(g => {
          const tags = features.filter(f => f.slugs.includes(g.slug)).map(f => f.title);
          return <li key={g.slug}>
          <Link href={`/games/${g.slug}${tags.length ? "#playbound-enhancements" : ""}`} prefetch={false}>
            {g.cover && <span className={css.thumb}><CoverImage src={g.cover} alt={g.title + " cover art"} sizes="54px"/></span>}
            <span>{g.title}<small>{tags.join(" · ") || "Launcher installation"}</small></span>
          </Link>
          {g.install && <a aria-label={"Install "+g.title} href={g.install}>Install</a>}
        </li>;
        })}
      </ul>
      {!results.length && <p className="col-span-full">No matching games. <button onClick={()=>{search("");choose("");}}>Clear filters</button></p>}
      {results.length>limit && <button className={css.more} onClick={()=>show(limit+12)}>Show more games</button>}
    </div>
  </section>;
}
