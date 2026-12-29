import { describe, expect, it } from "vitest";
import type { Game } from "../data/types";
import { contextKey } from "../publicFacts/context";
import { checkEvidence, publishedEvidence, transition, type Scope, type Evidence } from "../publicFacts/evidence";
import { sessionEvidence } from "./reviewSessions";
import { inQueue, previewReport, reviewCounts } from "./evidenceReview";
import { INTEGRATION_SYSTEMS, type GameIntegrationReport } from "./types";

function row(): GameIntegrationReport {
  const systems = Object.fromEntries(INTEGRATION_SYSTEMS.map(k=>[k,{status:"live",detail:""}])) as GameIntegrationReport["systems"];
  return { slug:"one", title:"One", catalogStatus:"published", done:INTEGRATION_SYSTEMS.length,
    total:INTEGRATION_SYSTEMS.length, systems, installPlatforms:[],
    evidence:{sessions:[], unavailable:false, editions:[], campaign:null} };
}

describe("integration evidence preview", () => {
  it("does not change prior scoring or count edition sessions for the parent",()=>{
    const game = row();
    game.systems.serverBots.status = "na";
    const session = {platform:"Windows",version:"1",observed:"2026-06-10",distribution:"GOG"};
    game.evidence!.sessions.push({...session,edition:"other"});
    expect(inQueue(game,"sessions")).toBe(true);
    expect(previewReport(game).done).toBe(game.total-1);
    expect(game.systems.tested.status).toBe("live");
    game.evidence!.sessions.push({...session,edition:null});
    expect(reviewCounts([previewReport(game)])).toMatchObject({live:game.total-1,applicable:game.total-1,excluded:1,complete:1,sessions:1});
    game.evidence!.unavailable = true;
    expect(previewReport(game).systems.tested.status).toBe("blocked");
    game.systems.tested.status = "failed";
    expect(previewReport(game).systems.tested.status).toBe("failed");
  });
  it("separates a declined campaign and keeps ordinary game work visible",()=>{
    const r = row();
    r.systems.campaigns.status="blocked";
    expect(inQueue(r,"campaigns")).toBe(true);
    r.campaignReview = {declined:true,queued:true} as GameIntegrationReport["campaignReview"];
    expect(inQueue(r,"campaigns")).toBe(false);
    expect(reviewCounts([r])).toMatchObject({complete:0,declinedOnly:1,campaignOnly:0,other:0});
    r.systems.party.status = "todo";
    expect(inQueue(r,"player")).toBe(true);
    expect(reviewCounts([r]).other).toBe(1);
  });
  it("requires reviewed gameplay and discards expired, changed and unbound records",()=>{
    const scope: Scope={entity:"game",game:"one",target:"one",topic:"saves",platform:"Windows"};
    const input: Evidence={kind:"tested",version:"1",playSession:true,distribution:"GOG",guide:false,
      observed:"2026-06-03",expires:"2026-07-01",answer:"The first level works.",limitations:"Single player.",
      details:["Loaded a save and played the first level."],sourceLabel:"Test",source:"https://example.org/check"};
    const now = new Date("2026-06-04");
    const game = {slug:"one",platforms:["Windows"],status:"published",launcherInstall:{versionLabel:"1",url:"one"}} as Game;
    const draft=transition(null,{scope,action:"submit",input,revision:0},"writer",now);
    const state=transition(draft,{scope,action:"approve",reason:"Checked",revision:1},"reviewer",now);
    expect(sessionEvidence(game,[],[state],now)).toEqual([]);
    state.live!.context = contextKey(publishedEvidence(state,now)!,{game});
    expect(sessionEvidence(game,[],[state,state],now)).toEqual([{edition:null,platform:"Windows",version:"1",observed:input.observed,distribution:"GOG"}]);
    expect(()=>checkEvidence(scope,{...input,distribution:undefined},now)).toThrow();
    expect(()=>checkEvidence(scope,{...input,version:"nightly"},now)).toThrow();
    expect(sessionEvidence(game,[],[state],new Date(input.expires))).toEqual([]);
    expect(sessionEvidence(game,[],[{...state,live:{...state.live!,reviewer:"writer"}}],now)).toEqual([]);
    expect(sessionEvidence(game,[],[{...state,live:{...state.live!,playSession:undefined}}],now)).toEqual([]);
    game.launcherInstall!.url = "changed";
    expect(sessionEvidence(game,[],[state],now)).toEqual([]);
    expect(()=>checkEvidence({...scope,topic:"release"},input,now)).toThrow();
    expect(()=>checkEvidence(scope,{...input,kind:"configured"},now)).toThrow();
  });
});
