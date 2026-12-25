import { listDiscoverableGames } from "@/lib/access/discover";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { directoryGame, offersEnabled } from "@/lib/multiplayer/directorySource";
import PlayAvailability from "@/lib/models/PlayAvailability";
import dbConnect from "@/lib/db";

const headers = {"Cache-Control":"private, no-store"};
type Context = {params:Promise<{game:string}>};
async function handle(req:Request,context:Context) {
  const {game} = await context.params;
  const reply = (status:number,watching=false) => Response.json({watching},{status,headers});
  const userId = await getFriendsUserId(req,{launcherOnly:true});
  if (!userId) return reply(401);
  await dbConnect();
  if (req.method==="DELETE") {
    // Opting out remains available after the title or the worker is switched off.
    await PlayAvailability.updateOne({userId},game==="all" ? {$set:{roomWatches:[]}} : {$pull:{roomWatches:game}});
    return reply(200);
  }
  if (!offersEnabled() || !(await listDiscoverableGames()).some(g=>g.slug===game && directoryGame(g))) return reply(404);
  if (req.method==="GET") return reply(200,Boolean(await PlayAvailability.exists({userId,roomWatches:game})));
  await PlayAvailability.updateOne({userId},{$setOnInsert:{timezone:"UTC"}},{upsert:true});
  const updated = await PlayAvailability.updateOne({userId,$or:[{roomWatches:game},{"roomWatches.19":{$exists:false}}]},
    {$addToSet:{roomWatches:game}});
  return updated.matchedCount ? reply(200,true) : reply(409);
}
export {handle as GET,handle as PUT,handle as DELETE};
