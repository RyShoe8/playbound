"use client";

import { useState } from "react";
import Image from "next/image";
import styles from "./story.module.css";
import css from "./signal.module.css";

const scenes = [
  { label: "Solo", times: [26,49], pick: 0, metric: "Your ping", result: "Virginia responds 23 ms faster to your PC." },
  { label: "Party of 3", times: [148,65], pick: 1, metric: "Highest ping in your party", result: "Chicago keeps all three players at 65 ms or below. One friend would get 148 ms in Virginia." },
  { label: "Invite", times: [26,49], pick: 1, metric: "Your ping", result: "Your friend invited you to Chicago. An explicit room choice takes priority." },
];

export function SignalDemo() {
  const [scene, select] = useState(scenes[0]);
  return <div className={css.demo}>
    <div className={styles.switches} role="group" aria-label="Compare ways to join">
      {scenes.map(s=><button key={s.label} aria-pressed={s===scene} onClick={()=>select(s)}>{s.label}</button>)}
    </div>
    <div aria-live="polite" aria-atomic="true">
      <div className={css.diagram}>
        <div className={css.players}>
          {(scene===scenes[1]?["fox","astronaut","frog"]:["astronaut"]).map(a=><Image key={a} src={"/avatars/"+a+".svg"} height={62} width={62} alt={a === "astronaut" ? "Your astronaut avatar" : "Party member avatar: " + a} unoptimized/>)}
        </div>
        <svg viewBox="0 0 400 115" aria-hidden="true" preserveAspectRatio="none">
          {[0,1].map(i=><path key={i} d={`M200 0 C200 65 ${i?300:100} 41 ${i?300:100} 115`}
            stroke={scene.pick===i?"#76f7df":"#7391a7"} strokeDasharray={scene.pick===i?"":"4 6"}
            fill="none" strokeWidth="2.5" className={scene.pick===i?css.active:undefined}/>)}
        </svg>
        {["Virginia","Chicago"].map((city,i)=><div key={city} className={css.node} data-picked={scene.pick===i}>
          <span>{city}</span><strong>{scene.times[i]} ms</strong>
          <small>{scene.pick===i?"Selected":"Available"}</small>
        </div>)}
      </div>
      <p className={css.outcome}>{scene.result}</p>
      <p className={css.note}>Illustrative data · {scene.metric} · Lower is better</p>
    </div>
  </div>;
}
