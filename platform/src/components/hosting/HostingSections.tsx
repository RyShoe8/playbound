"use client";

import {useEffect, useRef, useState, type ReactNode} from "react";
import {inPreview} from "@/lib/preview";
import {BookOpen, Gamepad2, Globe2, Layers3, SlidersHorizontal, Users} from "lucide-react";

const sections = [
  ["packages","Arena plans",Layers3],
  ["dedicated-games","Dedicated games",Gamepad2],
  ["party-games","Party games",Users],
  ["panel-tour","Control panel",SlidersHorizontal],
  ["locations","Regions",Globe2],
  ["help","Help",BookOpen],
] as const;

function sectionFor(hash: string) {
  const id = hash.slice(1);
  if (id === "games") return "dedicated-games";
  if (id === "plans") return "packages";
  return sections.find(([key])=>key === id)?.[0];
}

/** Keep the plan, filters and demo mounted while people compare options.
 * Real fragment links still work on a reload and without client JavaScript. */
export function HostingSections({children, dedicated, party}: {
  children: ReactNode; dedicated:number; party:number;
}) {
  const [active, setActive] = useState<string>();
  const host = useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if (!inPreview("hosting")) return;
    function show() {
      const selected = sectionFor(location.hash);
      setActive(selected || "packages");
    }
    show();
    window.addEventListener("hashchange",show);
    return ()=>window.removeEventListener("hashchange",show);
  },[]);
  useEffect(()=>{
    if (!active || !sectionFor(location.hash)) return;
    const node = location.hash === "#plans" ? document.getElementById("plans") : host.current;
    node?.scrollIntoView({block:"start",behavior:"instant"});
  },[active]);
  if (!inPreview("hosting")) return <div className="space-y-8">{children}</div>;
  return <div ref={host} data-offer={active} className="pb-offers scroll-mt-24">
    <nav aria-label="Explore hosting" className="pb-offer-nav">
      {sections.map(([key,name,Icon])=><a key={key} href={"#"+key}
        aria-current={key===active ? "location" : undefined}
        onClick={e=>{
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          if (location.hash==="#"+key) {
            e.preventDefault();
            host.current?.scrollIntoView({block:"start"});
          }
        }}>
        <Icon size={17} aria-hidden/>{name}
        {key==="dedicated-games" ? <span>{dedicated}</span> : key==="party-games" ? <span>{party}</span> : null}
      </a>)}
    </nav>
    {children}
  </div>;
}
