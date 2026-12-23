"use client";

/* eslint-disable @next/next/no-img-element -- small decorative SVG faces */
import { useState } from "react";

const FACES = ["fox", "robot", "ghost", "frog", "penguin", "cat", "wizard", "bear"];
const dollars = (cents: number) => `$${cents % 100 ? (cents / 100).toFixed(2) : cents / 100}`;

export function GroupCost({ copy, expansion, freeNote }: { copy: number; expansion: number; freeNote: string }) {
  const [people, setPeople] = useState(4);
  const [extra, setExtra] = useState(false);
  const each = copy + (extra ? expansion : 0);
  return (
    <>
      <div className="ctlr">
        <label>
          How many of you? <br />
          <input type="range" min={1} max={8} value={people} onChange={(event) => setPeople(+event.target.value)} />
        </label>
        <div className="faces" aria-hidden="true">
          {FACES.slice(0, people).map((face) => <img key={face} src={`/guides/faces/${face}.svg`} alt={face + " player avatar"} />)}
        </div>
        <label className="sw">
          <input type="checkbox" checked={extra} onChange={(event) => setExtra(event.target.checked)} /> Everyone buys Space Age too
        </label>
      </div>
      <div className="costs">
        <div>
          <h3>Mindustry</h3>
          <div className="sum" style={{ color: "var(--a)" }}>$0</div>
          <p>{freeNote}</p>
        </div>
        <div>
          <h3>Factorio</h3>
          <div className="sum" style={{ color: "var(--b)" }} aria-live="polite">{dollars(each * people)}</div>
          <p>
            {people > 1
              ? `${people} people at ${dollars(each)} each. Everyone needs their own copy.`
              : `One copy${extra ? " and the expansion" : ""}.`}{" "}
            The Steam page says there are no plans for a sale.
          </p>
        </div>
      </div>
    </>
  );
}
