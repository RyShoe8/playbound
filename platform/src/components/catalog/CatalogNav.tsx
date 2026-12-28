"use client";

import Link from "next/link";
import { useEffect, useRef, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import {
  LayoutGrid, Layers, Puzzle, Gamepad2, Ellipsis, Music,
  Download, Images, Star, Trophy, Server, BookOpen, Newspaper, MessagesSquare,
  Wrench, HardDrive, Monitor, SlidersHorizontal, X, type IconType,
} from "@/components/icons";
import styles from "./CatalogNav.module.css";

export type SectionLink = {
  key: string;
  href: string;
  label?: string;
  count?: ReactNode;
};

const icons: Record<string, IconType> = {
  soundtrack: Music, overview: LayoutGrid, editions: Layers, mods: Puzzle,
  install: Download, controls: Gamepad2, media: Images, reviews: Star,
  achievements: Trophy, servers: Server, guides: BookOpen, news: Newspaper,
  discussion: MessagesSquare, fixes: Wrench, saves: HardDrive,
  requirements: Monitor, launch: SlidersHorizontal,
};

const primary = ["overview", "editions", "mods", "controls", "achievements", "servers", "media"];

const compactWidth = "(max-width: 540px)";
function watchWidth(update: () => void) {
  const media = window.matchMedia(compactWidth);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}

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
          if (active !== "overview" || event.button !== 0 ||
              event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          if (item.key === "soundtrack" && window.location.hash === "#soundtrack") {
            event.preventDefault();
            document.getElementById("soundtrack")?.scrollIntoView({block:"start"});
          }
          if (item.key !== "overview") return;
          const bar = nav.current;
          const content = bar?.nextElementSibling;
          if (!bar || !content) return;
          event.preventDefault();
          window.scrollBy({
            top: content.getBoundingClientRect().top - bar.offsetHeight,
            behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
          });
        }}>
        <Icon aria-hidden />
        <span>{item.label ?? item.key}</span>
        {item.count}
      </Link>
    );
  }

  const main = surface === "Edition"
    ? ["overview", "servers", "install", "controls", "mods", "achievements", "media"]
    : surface === "Mod" ? [...primary, "guides", "reviews"] : primary;
  const compact = useSyncExternalStore(watchWidth, () => window.matchMedia(compactWidth).matches, () => false);
  const ordered = surface === "Mod" && !grouped ? items
    : main.flatMap(key => items.filter(item => item.key === key));
  const direct = compact && items.length > 6 ? ordered.slice(0, 5) : ordered;
  const extra = items.filter(item => !direct.includes(item));
  const current = extra.find(item => item.key === active);

  return (
    <nav ref={nav} aria-label={surface + " sections"} className={styles.nav} data-surface={surface}>
      <div className={styles.row}>
        {direct.map(link)}
        {extra.length > 0 && (
          <details key={active} onKeyDown={navigate}
            onToggle={event => {
              const panel = event.currentTarget;
              if (panel.open) panel.lastElementChild?.scrollIntoView({ block: "nearest" });
            }}>
            <summary data-active={current ? "true" : undefined}
              aria-label={current ? "More, " + (current.label ?? current.key) : "More"}>
              <Ellipsis aria-hidden /><X aria-hidden />
              <span>{current?.label ?? current?.key ?? "More"}</span>
            </summary>
            <div className={styles.menu}>{extra.map(link)}</div>
          </details>
        )}
      </div>
    </nav>
  );
}
