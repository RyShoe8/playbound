"use client";

import { useEffect, useRef, useState } from "react";
import { GuideIcon } from "../GuideIcon";
import { BeltLabModel } from "./beltModel";

const START: [string, string] = [
  "Copper becomes ammunition. As long as the belt runs, the wave dies at the edge of the screen.",
  "Ore becomes plates, plates become science, science becomes the next thing to build.",
];

export function BeltLab() {
  const mindustry = useRef<HTMLCanvasElement>(null);
  const factorio = useRef<HTMLCanvasElement>(null);
  const model = useRef<BeltLabModel | null>(null);
  const [cut, setCut] = useState(false);
  const [second, setSecond] = useState(false);
  const [round, setRound] = useState(0);
  const [words, setWords] = useState(START);

  useEffect(() => {
    const left = mindustry.current?.getContext("2d");
    const right = factorio.current?.getContext("2d");
    if (!left || !right || !mindustry.current) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lab = new BeltLabModel();
    model.current = lab;
    lab.skip(2);
    lab.draw(left, right);
    if (still) return;

    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      lab.step(Math.min(0.05, (now - last) / 1000));
      last = now;
      lab.draw(left, right);
      const next = lab.words();
      setWords((old) => (old[0] === next[0] && old[1] === next[1] ? old : next));
      frame = requestAnimationFrame(tick);
    };
    const watch = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (!entry.isIntersecting) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    });
    watch.observe(mindustry.current);
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [round]);

  function change(nextCut: boolean, nextSecond: boolean) {
    setCut(nextCut);
    setSecond(nextSecond);
    const lab = model.current;
    if (!lab) return;
    lab.set(nextCut, nextSecond);
    const left = mindustry.current?.getContext("2d");
    const right = factorio.current?.getContext("2d");
    // With reduced motion, jump ahead to what the change led to.
    if (left && right && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      lab.skip(18);
      lab.draw(left, right);
      setWords(lab.words());
    }
  }

  return (
    <>
      <div className="ctl">
        <button type="button" className={`btn ${cut ? "go" : "cut"}`} onClick={() => change(!cut, second)}>
          <GuideIcon name={cut ? "wrench" : "x"} />{cut ? "Fix the belt" : "Cut the belt"}
        </button>
        <button type="button" className="btn" aria-pressed={second} onClick={() => change(cut, !second)}>
          <GuideIcon name="plus" />{second ? "Remove the second drill" : "Add a second drill"}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setCut(false);
            setSecond(false);
            setWords(START);
            setRound(round + 1);
          }}
        >
          <GuideIcon name="refresh" />Start over
        </button>
      </div>
      <div className="labs">
        <div className="scene">
          <canvas ref={mindustry} width={1120} height={600} role="img" aria-label="Animated model of a Mindustry base: a belt feeds copper to two turrets defending a core" />
          <div><h3>Mindustry</h3><p aria-live="polite">{words[0]}</p></div>
        </div>
        <div className="scene">
          <canvas ref={factorio} width={1120} height={600} role="img" aria-label="Animated model of a Factorio line: ore becomes plates, then science, then research" />
          <div><h3>Factorio</h3><p aria-live="polite">{words[1]}</p></div>
        </div>
      </div>
    </>
  );
}
