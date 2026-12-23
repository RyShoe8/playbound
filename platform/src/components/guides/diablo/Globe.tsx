"use client";

import { useEffect, useRef, type PointerEvent } from "react";
import { GuideIcon, type GuideIconName } from "../GuideIcon";

const SIZE = 340;
const C = SIZE / 2;
const GLASS = 138;

type Liquid = { level: number; slosh: number; phase: number; colors: readonly [string, string] };

function paint(x: CanvasRenderingContext2D, { level, slosh, phase, colors }: Liquid, t: number) {
  x.clearRect(0, 0, SIZE, SIZE);
  const ring = x.createLinearGradient(0, 10, 0, 330);
  ring.addColorStop(0, "#a58c78");
  ring.addColorStop(0.5, "#4d3a32");
  ring.addColorStop(1, "#1c1312");
  x.fillStyle = ring;
  x.beginPath();
  x.arc(C, C, 164, 0, 7);
  x.fill();
  x.lineWidth = 6;
  x.strokeStyle = "#0c0809";
  x.stroke();
  for (let i = 0; i < 12; i++) {
    const angle = (i * Math.PI) / 6;
    x.fillStyle = "#d8c3a5";
    x.lineWidth = 3;
    x.beginPath();
    x.arc(C + 151 * Math.cos(angle), C + 151 * Math.sin(angle), 6, 0, 7);
    x.fill();
    x.stroke();
  }

  x.save();
  x.beginPath();
  x.arc(C, C, GLASS, 0, 7);
  x.fillStyle = "#100a0b";
  x.fill();
  x.clip();
  const top = C + GLASS - 2 * GLASS * (0.04 + 0.92 * level);
  const wave = (offset: number) => {
    const height = 3 + 9 * slosh;
    x.beginPath();
    x.moveTo(0, SIZE);
    for (let q = 0; q <= SIZE; q += 10) {
      x.lineTo(q, top + Math.sin(q * 0.028 + t * 1.7 + phase + offset) * height + Math.sin(q * 0.05 - t * 1.1 + offset) * height * 0.5);
    }
    x.lineTo(SIZE, SIZE);
    x.closePath();
  };
  x.globalAlpha = 0.55;
  x.fillStyle = colors[0];
  wave(2);
  x.fill();
  x.globalAlpha = 1;
  const liquid = x.createLinearGradient(0, top, 0, 320);
  liquid.addColorStop(0, colors[0]);
  liquid.addColorStop(1, colors[1]);
  x.fillStyle = liquid;
  wave(0);
  x.fill();
  x.fillStyle = "#ffffff44";
  for (let b = 0; b < 9; b++) {
    const y = 320 - ((t * (18 + b * 5) + b * 47) % 260);
    if (y <= top + 10) continue;
    x.beginPath();
    x.arc(70 + b * 25 + Math.sin(t + b) * 6, y, 2 + (b % 3), 0, 7);
    x.fill();
  }
  const shade = x.createRadialGradient(C, C, GLASS * 0.55, C, C, GLASS);
  shade.addColorStop(0, "#0000");
  shade.addColorStop(1, "#000b");
  x.fillStyle = shade;
  x.fillRect(0, 0, SIZE, SIZE);
  x.restore();
  x.fillStyle = "#ffffff38";
  x.beginPath();
  x.ellipse(C - 52, C - 78, 44, 22, -0.6, 0, 7);
  x.fill();
}

/** A glass globe of liquid. Drag it, or use the slider under it. */
export function Globe({
  label,
  icon,
  accent,
  colors,
  phase,
  value,
  onChange,
}: {
  label: string;
  icon: GuideIconName;
  accent: string;
  colors: readonly [string, string];
  phase: number;
  value: number;
  onChange: (value: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const target = useRef(value);
  const slosh = useRef(0);
  const redraw = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (target.current !== value) slosh.current = 1;
    target.current = value;
    redraw.current?.();
  }, [value]);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let level = 0;
    let frame = 0;
    let last = 0;
    const draw = (now: number) => {
      const t = now / 1000;
      const dt = Math.min(0.05, t - last);
      last = t;
      level += (target.current / 5 - level) * (calm ? 1 : Math.min(1, dt * 5));
      slosh.current *= 0.96;
      paint(ctx, { level, slosh: calm ? 0 : slosh.current, phase, colors }, calm ? 0 : t);
      if (!calm) frame = requestAnimationFrame(draw);
    };
    if (calm) redraw.current = () => draw(performance.now());
    draw(performance.now());
    cancelAnimationFrame(frame);
    const watch = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (entry.isIntersecting) frame = requestAnimationFrame(draw);
    });
    watch.observe(el);
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
      redraw.current = null;
    };
  }, [phase, colors]);

  function pour(event: PointerEvent<HTMLCanvasElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const level = Math.round(5 * (1 - (event.clientY - box.top - box.height * 0.1) / (box.height * 0.8)));
    onChange(Math.max(0, Math.min(5, level)));
  }

  return (
    <div className="globe" style={{ ["--c" as string]: accent }}>
      <div className="orb">
        <canvas
          ref={canvas}
          width={SIZE}
          height={SIZE}
          aria-hidden="true"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            pour(event);
          }}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) pour(event);
          }}
        />
        <GuideIcon name={icon} />
      </div>
      <label>
        {label}
        <input type="range" min={0} max={5} step={1} value={value} onChange={(event) => onChange(Number(event.target.value))} />
      </label>
    </div>
  );
}
