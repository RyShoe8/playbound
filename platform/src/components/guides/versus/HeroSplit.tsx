"use client";

import { useRef, useState, type CSSProperties, type ReactNode } from "react";

/** Two full-width backdrops with a slanted divider the visitor can drag. */
export function HeroSplit({ left, right, children, label = "Mindustry and Factorio side by side" }: { label?: string; left: ReactNode; right: ReactNode; children: ReactNode }) {
  const hero = useRef<HTMLElement>(null);
  const [split, setSplit] = useState(50);
  const move = (value: number) => setSplit(Math.max(12, Math.min(88, value)));

  return (
    <section
      ref={hero}
      className="hero"
      id="top"
      aria-label={label}
      style={{ "--x": `${split}%` } as CSSProperties}
    >
      {left}
      {right}
      <div className="seam"><i /></div>
      <button
        type="button"
        className="grip"
        role="slider"
        aria-label="Drag to show more of either game"
        aria-valuemin={12}
        aria-valuemax={88}
        aria-valuenow={Math.round(split)}
        onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={(event) => {
          if (!hero.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const box = hero.current.getBoundingClientRect();
          move(((event.clientX - box.left) / box.width) * 100);
        }}
        onKeyDown={(event) => {
          const step = { ArrowLeft: -4, ArrowRight: 4, ArrowDown: -4, ArrowUp: 4, Home: -100, End: 100 }[event.key];
          if (!step) return;
          event.preventDefault();
          move(split + step);
        }}
      >
        vs
      </button>
      {children}
    </section>
  );
}
