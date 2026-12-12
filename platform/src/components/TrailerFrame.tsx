"use client";

import { useEffect, useRef, type IframeHTMLAttributes } from "react";

export function TrailerFrame({ src, ...props }: IframeHTMLAttributes<HTMLIFrameElement>) {
  const ref = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const frame = ref.current;
    if (!frame || !src) return;
    if (frame.getAttribute("src") !== src) frame.src = src;
    return () => frame.removeAttribute("src");
  }, [src]);
  return <iframe ref={ref} src={src} {...props} />;
}
