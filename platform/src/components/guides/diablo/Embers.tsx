"use client";

import { useEffect, useRef } from "react";

/** Sparks drifting up the hero. Nothing is drawn off screen or for visitors who prefer less motion. */
export function Embers() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const sparks = Array.from({ length: 60 }, () => ({
      x: Math.random(),
      y: Math.random(),
      speed: 0.4 + Math.random(),
      size: 0.6 + Math.random() * 1.8,
    }));
    let frame = 0;
    let last = 0;
    const draw = (now: number) => {
      const t = now / 1000;
      const dt = Math.min(0.05, t - last);
      last = t;
      if (el.width !== el.clientWidth || el.height !== el.clientHeight) {
        el.width = el.clientWidth;
        el.height = el.clientHeight;
      }
      ctx.clearRect(0, 0, el.width, el.height);
      for (const spark of sparks) {
        spark.y -= dt * 0.05 * spark.speed;
        spark.x += Math.sin(t * spark.speed + spark.size * 9) * dt * 0.012;
        if (spark.y < 0) {
          spark.y = 1;
          spark.x = Math.random();
        }
        ctx.globalAlpha = 0.2 + 0.6 * spark.y * (0.6 + 0.4 * Math.sin(t * 5 * spark.speed + spark.size));
        ctx.fillStyle = spark.size > 1.6 ? "#ffb35c" : "#ff6a35";
        ctx.beginPath();
        ctx.arc(spark.x * el.width, spark.y * el.height, spark.size, 0, 7);
        ctx.fill();
      }
      frame = requestAnimationFrame(draw);
    };
    const watch = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (entry.isIntersecting) frame = requestAnimationFrame(draw);
    });
    watch.observe(el);
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return <canvas ref={canvas} className="embers" aria-hidden="true" />;
}
