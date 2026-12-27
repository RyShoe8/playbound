import {notFound} from "next/navigation";
import {FrontierHunters} from "@/components/hosting/FrontierHunters";
import {isPendingDedicatedProfile} from "@/lib/dedicatedHosting/pendingGames";
export const metadata={robots:{index:false,follow:false}};
export default async function HunterPage({params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  if(isPendingDedicatedProfile("monster-hunter-frontier:base")||!/^[0-9a-f]{24}$/.test(id))notFound();
  return <main className="mx-auto max-w-xl space-y-5 px-4 py-10">
    <h1 className="text-2xl font-bold">Monster Hunter Frontier</h1>
    <FrontierHunters key={id} id={id}/>
  </main>;
}
