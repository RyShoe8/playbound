"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { connectCardRow } from "../../../public/library-owned/cardRow.mjs";

type ShelfProps = {
  label: string;
  children: ReactNode;
  heading?: ReactNode;
  trackClassName?: string;
  groupLabel?: string;
  hideHeadingWhenFit?: boolean;
};

export function CatalogShelf({ label, children, heading, trackClassName = "pb-track", hideHeadingWhenFit, groupLabel }: ShelfProps) {
  const id = useId();
  const track = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  useEffect(() => connectCardRow(track.current!, controls.current!), []);
  return <div className="pb-shelf">
    <div className={hideHeadingWhenFit || !heading ? "pb-row-heading pb-row-optional" : "pb-row-heading"}>
      {heading}
      <div className="pb-row-nav" ref={controls} hidden>
        <button type="button" aria-controls={id} aria-label={"Previous " + label} disabled />
        <button type="button" aria-controls={id} aria-label={"Next " + label} disabled />
      </div>
    </div>
    <div ref={track} id={id} role={groupLabel ? "group" : "region"} aria-label={groupLabel ?? label} className={trackClassName}>{children}</div>
  </div>;
}
