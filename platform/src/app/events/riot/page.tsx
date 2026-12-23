import {Suspense} from "react";
import Link from "next/link";
import {getFriendsUserId} from "@/lib/friendsAuth";
import {riotConfigured,riotLinks} from "@/lib/events/valorant.server";
import {inPreview} from "@/lib/preview";
type Props={searchParams:Promise<{status?:string}>};
export default function Page(props:Props){
  return <main className="mx-auto max-w-xl space-y-5 py-12 px-4">
    <p className="new-eyebrow">Campaigns</p><h1 className="text-3xl font-bold">Link VALORANT</h1>
    <Suspense fallback="Checking your link…"><Account {...props}/></Suspense>
    <Link className="underline" href="/events">Back to events</Link>
  </main>;
}
async function Account({searchParams}:Props){
  const id=await getFriendsUserId();
  if(!id)return <Link className="new-button primary" href="/login?callbackUrl=%2Fevents%2Friot">Sign in to PlayBound</Link>;
  const linked=!!await (await riotLinks()).findOne({_id:id},{projection:{_id:1}});
  const enabled=inPreview("party")&&riotConfigured()&&process.env.PLAYBOUND_CAMPAIGN_ROOMS==="1";
  return <form method="post" action="/api/auth/riot" className="space-y-4">
    {(await searchParams).status==="retry"&&<p role="alert">Couldn’t link this account. Check that it isn’t already linked to another player and try again.</p>}
    <p>Linking makes your campaign gameplay data public to people with the campaign link. PlayBound checks completed custom matches and shows your PlayBound name, side, kills, deaths and results.</p>
    <p>We store your Riot player ID and consent date. Unlink to stop future checks. Previously recorded results remain in campaign history.</p>
    {linked?<><p>Your Riot account is linked.</p><button className="new-button" name="action" value="unlink">Unlink Riot account</button></>:
      enabled?<><label className="block"><input required type="checkbox" name="consent" value="yes"/> I agree to share my campaign results.</label>
        <button className="new-button primary">Connect with Riot</button></>:<p>Riot account linking is currently unavailable.</p>}
  </form>;
}
