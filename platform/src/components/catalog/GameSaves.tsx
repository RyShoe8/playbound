import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { loadGameEnhancements } from "@/components/GameEnhancements";
import { SaveControls } from "./SaveControls";

export async function GameSaves({game,edition}:{game:Game;edition?:Edition}) {
  const features = await loadGameEnhancements(game, [], edition);
  const rule = features.find(f=>f.key==="cloud_saves" && !f.editions?.length);
  if(!rule)return null;
  return <SaveControls slug={game.slug} edition={edition?.slug || "official"} name={edition?.name || game.title} detail={rule.detail} />;
}
