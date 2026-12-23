"use client";

/* eslint-disable @next/next/no-img-element -- a decorative SVG moved by script */
import { useEffect, useRef, useState } from "react";

const PRAISE = ["Nice.", "You’re a natural.", "Now imagine three friends doing this.", "You can stop whenever you like.", "Seriously, go start a party."];
type Key = "left" | "right" | "jump" | "run";
const BUTTONS: { key: Key; className: string; label: string; text: string; pad: "dp" | "ab" }[] = [
  { key: "jump", className: "up", label: "Up", text: "▲", pad: "dp" },
  { key: "left", className: "lf", label: "Left", text: "◀", pad: "dp" },
  { key: "right", className: "rt", label: "Right", text: "▶", pad: "dp" },
  { key: "run", className: "B", label: "B, run", text: "B", pad: "ab" },
  { key: "jump", className: "A", label: "A, jump", text: "A", pad: "ab" },
];

const nextCoin = (width: number) => 60 + Math.random() * Math.max(40, width - 120);
const clock = () => performance.now();

/** A phone controller to try on the page: walk, jump and pick up the coin. */
export function PhoneDemo() {
  const stage = useRef<HTMLDivElement>(null);
  const fox = useRef<HTMLImageElement>(null);
  const world = useRef({ x: 30, y: 0, speedUp: 0, coin: 190, last: 0, frame: 0, held: new Set<Key>() });
  const [coins, setCoins] = useState(0);
  const [coin, setCoin] = useState(190);

  useEffect(() => {
    const state = world.current;
    return () => cancelAnimationFrame(state.frame);
  }, []);

  function step(now: number) {
    const w = world.current;
    const width = stage.current?.clientWidth ?? 400;
    const dt = Math.min(0.04, (now - w.last) / 1000);
    w.last = now;
    const direction = Number(w.held.has("right")) - Number(w.held.has("left"));
    w.x = Math.max(0, Math.min(width - 84, w.x + direction * (w.held.has("run") ? 420 : 230) * dt));
    if (w.held.has("jump") && w.y === 0) w.speedUp = 430;
    w.y += w.speedUp * dt;
    w.speedUp -= 1250 * dt;
    if (w.y <= 0) {
      w.y = 0;
      w.speedUp = 0;
    }
    if (fox.current) fox.current.style.transform = `translate(${w.x}px, ${-w.y}px) scaleX(${w.held.has("left") ? -1 : 1})`;
    if (Math.abs(w.coin + 13 - w.x - 37) < 44 && w.y > 4) {
      w.coin = nextCoin(width);
      setCoin(w.coin);
      setCoins((n) => n + 1);
    }
    w.frame = w.held.size || w.y > 0 ? requestAnimationFrame(step) : 0;
  }

  function press(key: Key) {
    const w = world.current;
    w.held.add(key);
    if (w.frame) return;
    w.last = clock();
    w.frame = requestAnimationFrame(step);
  }
  const release = (key: Key) => world.current.held.delete(key);

  const pad = (side: "dp" | "ab") => (
    <div className={side}>
      {BUTTONS.filter((button) => button.pad === side).map((button) => (
        <button
          key={button.className}
          type="button"
          className={button.className}
          aria-label={button.label}
          onPointerDown={(event) => {
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            press(button.key);
          }}
          onPointerUp={() => release(button.key)}
          onPointerCancel={() => release(button.key)}
          onBlur={() => release(button.key)}
          onKeyDown={(event) => {
            if (event.key !== " " && event.key !== "Enter") return;
            event.preventDefault();
            press(button.key);
          }}
          onKeyUp={() => release(button.key)}
          onContextMenu={(event) => event.preventDefault()}
        >
          {button.text}
        </button>
      ))}
    </div>
  );

  return (
    <div>
      <div className="hand" role="group" aria-label="Sample phone controller. Try the buttons.">{pad("dp")}{pad("ab")}</div>
      <div className="mini" ref={stage}>
        <img ref={fox} src="/guides/faces/fox-cut.svg" alt="Fox player in the phone controller demo" style={{ transform: "translate(30px, 0)" }} />
        <i style={{ left: coin }} />
      </div>
      <p style={{ textAlign: "center", marginTop: "10px", fontSize: "15px" }} aria-live="polite">
        {coins ? `${coins} coin${coins > 1 ? "s" : ""}. ${PRAISE[Math.min(PRAISE.length - 1, Math.floor((coins - 1) / 2))]}` : "Go on, press something."}
      </p>
    </div>
  );
}
