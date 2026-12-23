"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { mountBracketDemo, tournamentGuide } from "../../../public/library-owned/tournamentPreview.mjs";

export function TournamentDesk() {
  const demo = useRef<HTMLDivElement>(null);
  const update = useRef<ReturnType<typeof mountBracketDemo> | null>(null);
  const [size, setSize] = useState(1);
  useEffect(() => {
    if (demo.current) update.current = mountBracketDemo(demo.current);
    return () => { update.current = null; };
  }, []);
  useEffect(() => { update.current?.(size); }, [size]);
  return <section className="pb-tourney" aria-label="Tournament guide">
    <div className="pb-tourney-stage">
      <div className="pb-tourney-pitch">
        <strong>Single elimination</strong>
        <h2>{tournamentGuide.title}</h2>
        <p>{tournamentGuide.intro}</p>
        <div className="pb-tourney-sizes" role="group" aria-label="Team size">
          {tournamentGuide.sizes.map(n => <button key={n} type="button" aria-pressed={size===n}
            onClick={()=>setSize(n)}>{n}v{n}</button>)}
        </div>
        <Link className="pb-tourney-create" href={`/events/create?teamSize=${size}`}>Create {size}v{size} tournament →</Link>
      </div>
      <div className="pb-demo" ref={demo}/>
    </div>
    <ol>{tournamentGuide.steps.map(([title,body])=><li key={title}><h3>{title}</h3><p>{body}</p></li>)}</ol>
  </section>;
}
