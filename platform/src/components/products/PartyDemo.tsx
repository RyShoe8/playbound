"use client";

import Image from "next/image";
import { useState } from "react";
import css from "./party.module.css";

const squad = [["Rook", "fox"], ["You", "astronaut"], ["Sidewinder", "dragon"]];

export function PartyDemo() {
  const [ready, setReady] = useState(false);
  return <div className={css.party}>
    <div className={css.people} data-ready={ready}>
      {squad.map(([name, avatar], index) => <div key={name}>
        <div><Image src={"/avatars/"+avatar+".svg"} alt={(name === "You" ? "Your " : name + "’s ") + avatar + " avatar"} width={120} height={120} unoptimized/></div>
        <strong>{name}</strong>
        <span>{index !== 1 || ready ? "Ready" : "Waiting"}</span>
      </div>)}
    </div>
    <div className={css.match}>
      <Image src="/games/xonotic/cover.webp" width={62} height={76} alt="Xonotic cover art"/>
      <div><strong>Friday Night Arena</strong><span aria-live="polite">Xonotic · {ready ? "3 of 3 ready" : "2 of 3 ready"}</span></div>
      <button aria-pressed={ready} onClick={()=>setReady(!ready)}>{ready ? "Unready" : "Ready up"}</button>
    </div>
    <p>{ready ? "Everyone’s ready. The party leader can start the match." : "Try readying up in this sample party."}</p>
  </div>;
}
