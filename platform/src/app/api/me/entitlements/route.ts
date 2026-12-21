import { multiPassPublic } from "@/lib/multiPass/visibility";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { membership } from "@/lib/multiPass/store";
import { exclusiveLibrary, partyOwned } from "@/lib/multiPass/access";
export async function GET(req: Request) {
  const id = await getFriendsUserId(req);
  const pass = await membership(id);
  const [owned, games] = await Promise.all([
    partyOwned(id),
    exclusiveLibrary(id, pass.active),
  ]);
  return Response.json(
    { ...(multiPassPublic ? { multiPass: pass, multiPassPublic } : {}), showAds: !pass.adFree, games, owned },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
