"use client";

import {useState} from "react";

const steps=["Lineup","Lobby","Results"];
const example=[
  {team:"Red",color:"bg-rose-400",players:["Ace","Kit","Ray","Jax","Pip"],kills:[19,17,15,14,12],deaths:[16,14,13,12,11]},
  {team:"Blue",color:"bg-sky-400",players:["Skye","Echo","Scout","Mo","Fox"],kills:[17,15,13,11,10],deaths:[15,14,17,15,16]},
];

// Public demonstration only. These controls never call the campaign or Riot APIs.
export function ValorantWalkthrough(){
  const [step,setStep]=useState(0);
  return <section className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-5 text-sm leading-relaxed">
    <div><p className="new-eyebrow">Example · Fictional players</p>
      <h2 className="text-xl font-bold">How a match counts</h2></div>
    <div className="flex gap-1 rounded-xl bg-muted p-1" role="group" aria-label="Example match">
      {steps.map((name,i)=><button key={name} type="button" aria-pressed={step===i} onClick={()=>setStep(i)}
        className="min-h-10 flex-1 rounded-lg text-xs font-bold aria-pressed:bg-background aria-pressed:text-primary sm:text-sm">{name}</button>)}
    </div>
    <div className="space-y-4" aria-live="polite">
      {step===0?<p>Form a VALORANT party with room for ten linked players. The leader chooses the region and daily or weekly schedule. Keep the same teams for all three matches.</p>:
        step===1?<><p className="font-semibold">Ascent · NA · 10 of 10 ready</p>
          <p>Everyone readies up in PlayBound within 15 minutes. Once all ten are ready, the leader creates a Standard custom game in VALORANT. Match the teams below before starting.</p></>:
        <><p className="font-semibold">Red won Ascent · Red leads 1–0</p>
          <p>PlayBound checks Riot’s completed match record against the map, start time, mode, teams and ten linked accounts. A mismatch leaves the score unchanged.</p></>}
      <div className="grid grid-cols-2 gap-3">
        {example.map(({team,color,players,kills,deaths})=><div key={team} className="min-w-0">
          <h3 className="mb-1 flex items-center gap-2 font-bold"><span className={"size-2 rounded-full "+color}/>{team}</h3>
          <table className="w-full text-left text-xs tabular-nums sm:text-sm" aria-label={team+" example team"}>
            {step===2&&<thead><tr><th>Player</th><th className="text-right">K</th><th className="text-right">D</th></tr></thead>}
            <tbody>{players.map((name,i)=><tr className="border-t border-border" key={name}>
              <th scope="row" className="py-1.5 font-medium">{name}</th>
              {step===2?<><td className="text-right">{kills[i]}</td><td className="text-right">{deaths[i]}</td></>:
                <td className="text-right text-muted-foreground">{step===0?"Linked":"Ready"}</td>}
            </tr>)}</tbody>
          </table>
        </div>)}
      </div>
      {step===2&&<p className="text-xs text-muted-foreground">K = kills · D = deaths. One of three matches saved. Return to Events for Bind.</p>}
    </div>
    <button type="button" className="new-button" onClick={()=>setStep((step+1)%steps.length)}>
      {["See lobby setup →","See sample results →","Restart example"][step]}
    </button>
  </section>;
}
