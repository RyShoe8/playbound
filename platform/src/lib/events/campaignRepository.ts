import { matchClaim } from "./campaignMatchClaim.server";
import type { mongo } from "mongoose";
import type { RecapTicket } from "./recapPolicy";
import { applyFinal, beginChapter, planFromTemplate, type Campaign, type ResultReader } from "./campaign";

export type CampaignDocument = { _id:string; providerMatchKeys?:string[]; campaign:Campaign; joinCode?:string; /** What each player picked after each mission. */ choices?:Record<string,Record<string,"time"|"room"|"go">>; videoRequests?:Record<string,RecapTicket>; series?:{linkedAt?:number;verifiedAttempts?:string[];goals:(import("./campaignFormats").Goal|null)[];reservation?:import("./campaignSeries.server").Reservation}; runner?:import("./campaignAutomation").Runner };

// Only the server running the match supplies a reader, never the event editor.
// Keep the attempt id across process restarts so a replay can resume from disk.
export function campaignRepository(table:mongo.Collection<CampaignDocument>) {
  async function get(eventId:string) {
    return (await table.findOne({_id:eventId}))?.campaign ?? null;
  }
  async function save(previous:Campaign|null,next:Campaign,verifiedAttempt?:string) {
    if (previous===next) return;
    if (!previous) {
      if (next.revision || next.next) throw Error("Campaign must start at the first map");
      await table.insertOne({_id:next.eventId,campaign:next});
      return;
    }
    if (next.eventId!==previous.eventId || next.revision!==previous.revision+1)
      throw Error("Unexpected campaign version");
    const claim=verifiedAttempt && await matchClaim(table,previous.eventId,next.chapters[previous.next].evidence!);
    const write=await table.updateOne({_id:previous.eventId,"campaign.revision":previous.revision},{
      $set:{campaign:next},
      ...(claim ? {$addToSet:{"series.verifiedAttempts":verifiedAttempt!,providerMatchKeys:claim}} : {})
    });
    if (!write.matchedCount) throw Error("Another session changed this campaign. Reload to continue.");
  }
  async function load(eventId:string) {
    const campaign=await get(eventId);
    if (!campaign) throw Error("Unknown campaign");
    return campaign;
  }
  return {
    get,save,
    async create(input:Parameters<typeof planFromTemplate>[0],reader:ResultReader) {
      const first=planFromTemplate(input,reader);
      await save(null,first);
      return first;
    },
    async start(eventId:string,revision:number,attempt:string,reader:ResultReader) {
      const previous=await load(eventId);
      const next=beginChapter(previous,attempt,reader);
      if (next!==previous && previous.revision!==revision) throw Error("Chapter has changed");
      await save(previous,next);
      return next;
    },
    async finish(eventId:string,attempt:string,reader:ResultReader,verifiedProvider=false) {
      const previous=await load(eventId);
      const next=await applyFinal(previous,reader,attempt);
      try {
        await save(previous,next,verifiedProvider ? attempt : undefined);
        return next;
      } catch (error) {
        // Another worker can win the same result while the reader is waiting.
        // A briefing edit or new attempt is a conflict, never overwrite it.
        const latest=await load(eventId);
        const evidence=latest.chapters[previous.next]?.evidence;
        if (evidence?.attempt===attempt && evidence.matchId===next.chapters[previous.next]?.evidence?.matchId)
          return latest;
        throw error;
      }
    },
  };
}
