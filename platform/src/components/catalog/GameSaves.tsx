import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { loadGameEnhancements } from "@/components/GameEnhancements";
import { SaveControls } from "./SaveControls";

export async function GameSaves({game,edition}:{game:Game;edition?:Edition}) {
  const features = await loadGameEnhancements(game, [], edition);
  const rule = features.find(f=>f.key==="cloud_saves" && !f.editions?.length);
  return <section className="game-panel">
    {!rule && <h2>Save files</h2>}
    {rule && <SaveControls slug={game.slug} edition={edition?.slug || "official"} name={edition?.name || game.title} detail={rule.detail} />}
    <details className="pb-notes"><summary>Where your progress lives</summary>
      <p><b>On this PC</b> · Use the game’s own Save or checkpoint system. Open the same edition and profile to continue. Keep a copy before changing builds or mods.</p>
      <p><b>In the cloud</b> · {rule ? "Finish saving and quit normally. Wait for PlayBound to finish backing up before switching PCs. Restore on the other PC with the game closed. Use Load Game if it opens at the menu." : "PlayBound has no verified cloud backup for this release. Check your store or game account for its own sync before moving PCs."}</p>
      <p><b>Online</b> · If a host stores your character or world, return to that same server and account. Restoring local files won’t roll the server back.</p>
    </details>
  </section>;
}
