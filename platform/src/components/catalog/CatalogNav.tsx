"use client";

import Link from "next/link";
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import {
  LayoutGrid, Layers, Puzzle, Radio, Gamepad2, UsersRound, Ellipsis,
  Download, Images, Star, Trophy, Server, BookOpen, Newspaper, MessagesSquare,
  Wrench, HardDrive, Monitor, SlidersHorizontal, CircleHelp, X, type LucideIcon,
} from "lucide-react";
import styles from "./CatalogNav.module.css";

export type SectionLink = {
  key: string;
  href: string;
  label?: string;
  count?: ReactNode;
};

const icons: Record<string, LucideIcon> = {
  overview: LayoutGrid, editions: Layers, online: Radio, mods: Puzzle,
  install: Download, controls: Gamepad2, media: Images, reviews: Star,
  achievements: Trophy, servers: Server, guides: BookOpen, news: Newspaper,
  discussion: MessagesSquare, fixes: Wrench, saves: HardDrive,
  requirements: Monitor, launch: SlidersHorizontal,
};

const groups = [
  { label: "Support", icon: CircleHelp, keys: ["install", "controls", "fixes", "saves", "requirements", "launch"] },
  { label: "Community", icon: UsersRound, keys: ["servers", "reviews", "discussion", "guides"] },
  { label: "More", icon: Ellipsis, keys: ["media", "achievements", "news"] },
];

function navigate(event: KeyboardEvent<HTMLDetailsElement>) {
  const panel = event.currentTarget;
  const summary = panel.querySelector("summary")!;
  if (event.key === "Escape" && panel.open) {
    panel.open = false;
    summary.focus();
    event.preventDefault();
    return;
  }
  if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  panel.open = true;
  const links = Array.from(panel.querySelectorAll("a"));
  const index = links.findIndex(link => link === document.activeElement);
  const last = links.length - 1;
  const next = event.key === "Home" ? 0 : event.key === "End" ? last :
    event.key === "ArrowUp" ? (index <= 0 ? last : index - 1) : (index + 1) % links.length;
  links[next].focus();
}

export function CatalogNav({ surface, active, items, grouped = true }: {
  surface: "Game" | "Edition" | "Mod";
  active: string;
  items: SectionLink[];
  grouped?: boolean;
}) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    function closeOutside(event: Event) {
      nav.current?.querySelectorAll<HTMLDetailsElement>("details[open]").forEach(panel => {
        if (!panel.contains(event.target as Node)) panel.open = false;
      });
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, []);

  function link(item: SectionLink) {
    const Icon = icons[item.key.split("-")[0]] ?? BookOpen;
    return (
      <Link key={item.key} data-tab={item.key} href={item.href}
        aria-current={active === item.key ? "page" : undefined}
        onClick={event => {
          const panel = event.currentTarget.closest("details");
          if (panel) panel.open = false;
        }}>
        <Icon aria-hidden />
        <span>{item.label ?? item.key}</span>
        {item.count}
      </Link>
    );
  }

  // Editions only have one setup destination. Keep Install one tap away.
  const menus = grouped ? groups.map(group => ({
    ...group,
    entries: items.filter(item => group.keys.includes(item.key.split("-")[0])),
  })).filter(menu => menu.entries.length && !(surface === "Edition" && menu.entries.length === 1)) : [];
  const direct = items.filter(item => !menus.some(menu => menu.entries.includes(item)));

  return (
    <nav ref={nav} aria-label={surface + " sections"} className={styles.nav} data-surface={surface}>
      <div className={styles.row}>
        <div className={styles.direct}>{direct.map(link)}</div>
        {menus.length > 0 && <div className={styles.groups}>
          {menus.map(({ label, icon: Icon, entries }) => {
            const current = entries.find(entry => entry.key === active);
            return (
              <details key={label + active} name={surface + "-sections"} onKeyDown={navigate}
                onToggle={event => {
                  const panel = event.currentTarget;
                  if (panel.open) panel.lastElementChild?.scrollIntoView({ block: "nearest" });
                }}>
                <summary data-active={current ? "true" : undefined} aria-label={current ? label + ", " + current.key : label}>
                  <Icon aria-hidden /><X aria-hidden />
                  <span>{current?.label ?? current?.key ?? label}</span>
                </summary>
                <div className={styles.menu}>{entries.map(link)}</div>
              </details>
            );
          })}
        </div>}
      </div>
    </nav>
  );
}
