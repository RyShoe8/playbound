"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";

export function CatalogShelf({ label, children }: { label: string; children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left:false, right:false });
  useEffect(() => {
    const el = track.current!;
    function measure() {
      const left = el.scrollLeft > 2;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setEdges(old => old.left === left && old.right === right ? old : {left,right});
    }
    const size = new ResizeObserver(measure);
    size.observe(el);
    el.addEventListener("scroll",measure,{passive:true});
    return () => { size.disconnect(); el.removeEventListener("scroll",measure); };
  }, [children]);
  function step(direction:number) {
    const el = track.current!;
    const width = (el.firstElementChild?.getBoundingClientRect().width || el.clientWidth) + 14;
    el.scrollBy({left:direction * width * Math.max(1,Math.floor(el.clientWidth / width)),behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
  }
  return <div className="pb-shelf">
    {(edges.left || edges.right) && <div className="pb-page">
      <button type="button" disabled={!edges.left} aria-label={"Previous "+label} onClick={()=>step(-1)}><ChevronLeft/></button>
      <button type="button" disabled={!edges.right} aria-label={"Next "+label} onClick={()=>step(1)}><ChevronRight/></button>
    </div>}
    <div ref={track} role="region" tabIndex={0} aria-label={label} className="pb-track">{children}</div>
  </div>;
}
