"use client";

import { useState, type ReactNode } from "react";

/** Folds long content on phones. The text is always in the page, and larger screens show it in full. */
export function PhoneFold({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <div className="phone-fold" data-open={open || undefined}>
    <div className="phone-fold-body">{children}</div>
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Show less" : label}</button>
  </div>;
}
