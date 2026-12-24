import {Suspense} from "react";
import Link from "next/link";
import {pageMetadata} from "@/lib/seo";
import {getFriendsUserId} from "@/lib/friendsAuth";
import {riotConfigured,riotLinks} from "@/lib/events/valorant.server";
import {siteRoomsEnabled} from "@/lib/events/campaignAvailability.server";
import {ValorantWalkthrough} from "./ValorantWalkthrough";

type Props={searchParams:Promise<{status?:string}>};
export const metadata=pageMetadata({
  title:"VALORANT campaign and Riot account setup",
  description:"Two teams play Ascent, Bind and Haven on VALORANT. Link your Riot account and PlayBound saves each confirmed result.",
  path:"/events/riot",
});
export default function Page(props:Props){
  return <main className="mx-auto max-w-5xl space-y-5 px-4 py-8">
    <Link className="text-sm font-semibold text-primary" href="/events?filter=campaign">← Campaigns</Link>
    <header className="overflow-hidden rounded-2xl bg-cover bg-center p-6 text-white sm:p-9"
      style={{backgroundImage:"linear-gradient(95deg,#0d1124 0%,#111329eb 38%,#16172c22 100%),url('/library-owned/valorant.svg')"}}>
      <p className="text-xs font-bold tracking-widest text-rose-200">VALORANT · 5v5 CUSTOM GAMES</p>
      <h1 className="my-3 text-3xl font-extrabold sm:text-4xl">After the buy round</h1>
      <p className="mb-5 max-w-sm text-sm leading-relaxed">Two teams play Ascent, Bind and Haven. PlayBound saves each confirmed result. The team with the most match wins takes the campaign.</p>
      <Link href="/events/campaigns/series-valorant" className="text-sm font-bold underline underline-offset-4">Explore all three matches and the sample recap →</Link>
    </header>
    <div className="grid items-start gap-5 md:grid-cols-[2fr_3fr]">
      <section className="space-y-4 rounded-2xl border border-border bg-card p-5 text-sm leading-relaxed">
        <h2 className="text-xl font-bold">Link your Riot account</h2>
        <p>Each player signs in to PlayBound, agrees to share results and signs in on Riot’s site. All ten players must opt in before the leader can start.</p>
        <p><strong>Linking makes your campaign stats public.</strong> Anyone with the campaign link can see your PlayBound name, team, kills, deaths and results.</p>
        <p>PlayBound stores your Riot player ID and consent date to check completed custom matches. Unlink here to stop future checks. Saved results stay in campaign history.</p>
        <p className="flex gap-4 text-xs font-medium"><Link className="underline" href="/privacy">Privacy policy</Link><Link className="underline" href="/terms">Terms of service</Link></p>
        <Suspense fallback="Checking account status…"><Account {...props}/></Suspense>
      </section>
      <ValorantWalkthrough/>
    </div>
    <p className="text-xs text-muted-foreground">Riot Games does not endorse PlayBound. PlayBound does not represent the opinions of Riot Games or the people who create or manage its games. Riot Games and its associated properties are trademarks or registered trademarks of Riot Games, Inc.</p>
  </main>;
}

async function Account({searchParams}:Props){
  const id=await getFriendsUserId();
  const enabled=siteRoomsEnabled()&&riotConfigured();
  const linked=id&&await (await riotLinks()).findOne({_id:id},{projection:{_id:1}});
  const {status}=await searchParams;
  return <form method="post" action="/api/auth/riot" className="space-y-4 border-t border-border pt-4">
    {status==="retry"&&<p role="alert">Couldn’t link this account. Check whether it’s linked to another player and try again.</p>}
    {status==="cancelled"&&<p role="status">Sign-in cancelled. Your link hasn’t changed.</p>}
    {status==="unlinked"&&id&&!linked&&<p role="status">Riot account unlinked.</p>}
    {linked?<><p>Your Riot account is linked.</p><button className="new-button" name="action" value="unlink">Unlink Riot account</button></>:
      !enabled?<p role="status" className="font-semibold">Preview only. Riot linking and live signups are closed.</p>:
      !id?<Link className="new-button primary" href="/login?callbackUrl=%2Fevents%2Friot">Sign in to PlayBound</Link>:
      <><label className="flex items-start gap-2"><input className="mt-1" required type="checkbox" name="consent" value="yes"/> I agree to share my campaign results publicly.</label>
        <button className="new-button primary">Connect with Riot</button></>}
  </form>;
}
