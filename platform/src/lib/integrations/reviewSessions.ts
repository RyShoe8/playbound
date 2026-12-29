import { publishedEvidence, type RecordState } from "../publicFacts/evidence";
import { reasonForReview } from "../publicFacts/context";
import type { Edition } from "../editionTypes";
import type { Game } from "../data/types";
import type { GameIntegrationReport } from "./types";

export function sessionEvidence(game:Game, editions:Edition[], records:RecordState[], now:Date) {
  const sessions:NonNullable<GameIntegrationReport["evidence"]>["sessions"] = [];
  const seen = new Set<string>();
  for(const record of records) {
    const item=publishedEvidence(record,now);
    if (!item?.playSession || !item.distribution || !record.live?.context || item.scope.game!==game.slug) continue;
    const edition=item.scope.entity==="edition" ? editions.find(e=>e.slug===item.scope.target && e.gameSlug===game.slug) : undefined;
    if(reasonForReview(item,{game,edition,editions},record.live.context)) continue;
    const build=edition?.detectedVersion || edition?.version || (edition ? null :
      game.launcherInstall?.detectedVersion || game.launcherInstall?.versionLabel);
    if (!build || build !== item.version || /^(latest|nightly|current|unknown)$/i.test(build)) continue;
    const key=JSON.stringify([edition?.slug,item.scope.platform,item.version,item.observed,item.distribution]);
    if(seen.has(key)) continue;
    seen.add(key);
    sessions.push({edition:edition?.slug ?? null, platform:item.scope.platform, version:item.version, observed:item.observed, distribution:item.distribution});
  }
  return sessions;
}
