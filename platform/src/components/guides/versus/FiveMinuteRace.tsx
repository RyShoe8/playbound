"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { GuideIcon } from "../GuideIcon";

const END = 300;
/** Five minutes play out in fifteen seconds. */
const SPEED = 20;

export type RaceStep = {
  /** Seconds after the first click. */
  at: number;
  title: string;
  /** "{done}" becomes the download's progress. */
  text: string;
  action?: ReactNode;
  /** A download that starts at `at` and finishes here, which may be after the race ends. */
  until?: number;
};
export type RaceLane = {
  side: "m" | "f";
  title: string;
  steps: RaceStep[];
  /** What the footer says from each moment on. */
  status: [at: number, text: string][];
  total: string;
};

const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/** Two games, one stopwatch. It renders finished, then replays when it scrolls into view. */
export function FiveMinuteRace({ lanes }: { lanes: RaceLane[] }) {
  const [time, setTime] = useState(END);
  const frame = useRef(0);
  const box = useRef<HTMLDivElement>(null);

  function run() {
    cancelAnimationFrame(frame.current);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTime(END);
      return;
    }
    const began = performance.now();
    const step = (now: number) => {
      const t = Math.max(0, Math.min(END, ((now - began) / 1000) * SPEED));
      setTime(t);
      if (t < END) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }

  useEffect(() => {
    if (!box.current) return;
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        watch.disconnect();
        run();
      },
      { threshold: 0.3 }
    );
    watch.observe(box.current);
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame.current);
    };
  }, []);

  return (
    <>
      <div className="head">
        <div>
          <h2>Which one can you be playing in five minutes?</h2>
          <p className="lead">You’re starting from nothing, and somebody just started a clock.</p>
        </div>
        <div className="clock">
          <output aria-live="off" aria-label="Time on the clock">{clock(time)}</output>
          <button type="button" className="btn" onClick={run}><GuideIcon name="refresh" />Run it again</button>
        </div>
      </div>
      <div className="lanes" ref={box}>
        {lanes.map((lane) => (
          <article key={lane.side} className={`lane ${lane.side}`}>
            <div>
              <h3>{lane.title}</h3>
              <ol>
                {lane.steps.map((step) => {
                  const done = step.until ? Math.max(0, Math.min(1, (time - step.at) / (step.until - step.at))) * 100 : 0;
                  return (
                    <li key={step.title} className={step.at <= time ? "on" : ""}>
                      <time>{clock(step.at)}</time>
                      <div>
                        <b>{step.title}</b>
                        <p>{step.text.replace("{done}", String(Math.round(done)))}</p>
                        {step.until ? <div className="dl"><i style={{ width: `${done}%` }} /></div> : null}
                        {step.action}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
            <div className="tot">
              <b>{[...lane.status].reverse().find(([at]) => at <= time)?.[1]}</b>
              <strong>{lane.total}</strong>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
