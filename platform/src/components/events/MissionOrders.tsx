import type { missionBriefing } from "@/lib/events/missionBriefing";

export type Orders = NonNullable<ReturnType<typeof missionBriefing>>;

export function MissionOrders({mission,part="mission"}:{mission:Orders;part?:string}){
  return <section aria-label="Mission briefing" className="pb-orders">
    <div className="pb-wire">
      <p className="pb-call">{mission.sender} <span aria-hidden="true">→</span> <strong>{mission.recipient}</strong></p>
      {mission.lead&&<p>{mission.lead}</p>}
      {mission.story.split(/\n\n+/).map((paragraph,i)=><p key={i}>{paragraph}</p>)}
      {mission.note&&<p className="pb-note"><strong>Host’s note</strong> {mission.note}</p>}
    </div>
    <div className="pb-objectives">
      {mission.orders.map(o=><div key={o.team} className="pb-objective">
        <p className="pb-call">{o.team} · {o.role}</p>
        <h3>{o.goal}</h3>
        <details><summary>How to play this {part}</summary>
          <ol>{o.steps.map((step,i)=><li key={i}>{step}</li>)}</ol>
          <p className="pb-note"><strong>{mission.voice?mission.voice+" on the radio":"Field tip"}</strong> {o.tip}</p>
        </details>
      </div>)}
      <p className="pb-rule">{mission.rule}</p>
    </div>
  </section>;
}
