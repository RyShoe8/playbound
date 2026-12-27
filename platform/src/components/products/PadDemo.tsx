"use client";

import { useState } from "react";
import css from "./pad.module.css";

const bindings = [
  { input: "A", key: "Space", action: "Jump", x: 448, y: 164, color: "#76edb9" },
  { input: "B", key: "Ctrl", action: "Crouch", x: 497, y: 116, color: "#ff879b" },
  { input: "X", key: "R", action: "Reload", x: 399, y: 116, color: "#7acfff" },
  { input: "Y", key: "E", action: "Interact", x: 448, y: 68, color: "#ffd278" },
];
const shell = "M134 31 Q93 31 71 78 C38 148 11 275 29 329 Q46 385 99 342 L187 253 Q198 242 222 242 H358 Q382 242 393 253 L481 342 Q534 385 551 329 C569 275 542 148 509 78 Q487 31 446 31 Z";

export function PadDemo() {
  const [selected, choose] = useState(bindings[0]);
  return <div className={css.demo}>
    <div className={css.pad} role="group" aria-label="Try four example controller mappings">
      <svg viewBox="0 0 580 380" aria-hidden="true">
        <defs>
          <linearGradient id="case" x2=".4" y2="1">
            <stop stopColor="#f5f3ff"/><stop offset=".17" stopColor="#bcb7e1"/><stop offset=".61" stopColor="#756f9e"/><stop offset="1" stopColor="#4d496a"/>
          </linearGradient>
          <linearGradient id="grip" x2=".6" y2="1">
            <stop stopColor="#918fc2"/><stop offset=".32" stopColor="#353552"/><stop offset=".87" stopColor="#171728"/><stop offset="1" stopColor="#706891"/>
          </linearGradient>
          <radialGradient id="thumb" cx=".42" cy=".32" r=".7">
            <stop stopColor="#30334d"/><stop offset=".6" stopColor="#1e2032"/><stop offset=".81" stopColor="#4d506a"/><stop offset="1" stopColor="#090b17"/>
          </radialGradient>
          <pattern id="texture" width="6" height="6" patternUnits="userSpaceOnUse">
            <circle cx="3" cy="3" r="1" fill="#b0acdd" opacity=".32"/>
          </pattern>
          <path id="handle" d="M80 80 Q60 134 107 181 L174 264 L99 342 Q46 385 29 329 C11 275 38 148 71 78Z"/>
        </defs>
        {[0,1].map(i=><g key={i} transform={i?"translate(580 0) scale(-1 1)":""}>
          <rect x="109" y="16" width="100" height="36" rx="13" fill="url(#grip)"/>
        </g>)}
        <path d={shell} transform="translate(0 11)" fill="#100f21" stroke="#494965" strokeWidth="3"/>
        <path d={shell} fill="url(#case)" stroke="#cdc2ff" strokeWidth="3"/>
        {[0,1].map(i=><g key={i} transform={i?"translate(580 0) scale(-1 1)":""}>
          <use href="#handle" fill="url(#grip)"/><use href="#handle" fill="url(#texture)"/>
        </g>)}
        <path d="M217 32H363L341 85Q336 99 315 99H265Q244 99 239 85Z" fill="url(#grip)"/>
        <rect x="261" y="43" width="58" height="5" rx="3" fill="#88efff"/>
        <image x="272" y="55" width="36" height="36" href="/brand/playbound-arcade-symbol-white.svg"/>
        {[240,340].map(x=><rect key={x} x={x-15} y="117" width="30" height="14" rx="7" fill="url(#grip)"/>)}
        {[[142,114],[346,199]].map(([x,y])=><g key={x} transform={`translate(${x},${y})`}>
          <circle r="54" fill="url(#grip)" stroke="#d2cbfd" strokeWidth="2"/>
          <circle r="46" fill="#0e0e20" stroke="#16152e" strokeWidth="5"/>
          <circle cy="-5" r="39" fill="url(#thumb)" stroke="#656585" strokeWidth="2"/>
          <circle cy="-5" r="32" fill="none" stroke="#9391ae" strokeDasharray="1 4" strokeWidth="4"/>
        </g>)}
        <circle cx="223" cy="201" r="45" fill="#554e77" stroke="#c7bee8"/>
        <path d="M211 166H235V189H258V213H235V236H211V213H188V189H211Z" stroke="#191831" strokeWidth="6" strokeLinejoin="round" fill="url(#grip)"/>
        <circle cx="223" cy="201" r="9" fill="#131629"/>
      </svg>
      {bindings.map(b=><button key={b.input} className={css.button} type="button" style={{left: b.x/5.8+"%", top:b.y/3.8+"%", color:b.color}}
        aria-label={"Try "+b.input} aria-pressed={b === selected} onClick={()=>choose(b)}>{b.input}</button>)}
    </div>
    <div className={css.result} aria-live="polite"><b style={{color:selected.color}}>{selected.input}</b> → <kbd>{selected.key}</kbd> <strong>{selected.action}</strong></div>
    <p>Try A, B, X or Y on the controller above. Example layout.</p>
  </div>;
}
