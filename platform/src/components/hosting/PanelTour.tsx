"use client";
import {useImperativeHandle,useRef,useState,type Ref} from "react";
import {ServerControl} from "./ServerControl";
import {registerDemo} from "./demoSession";

export type PanelDemoHandle = { open: () => void };

/** The real control panel on a practice server, opened over the page. */
export function PanelDemo({ref}: {ref: Ref<PanelDemoHandle>}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [session,setSession]=useState<ReturnType<typeof registerDemo>|null>(null);
  useImperativeHandle(ref,()=>({open(){setSession(registerDemo());dialog.current?.showModal()}}),[]);
  return <dialog ref={dialog} className="m-auto max-h-[92dvh] w-[min(96vw,1100px)] overflow-auto rounded-2xl border border-border bg-background text-foreground backdrop:bg-black/75" onClose={()=>{session?.close();setSession(null)}}>
    <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-border bg-card p-4"><strong>Practice server · Simulated actions</strong><button type="button" onClick={()=>dialog.current?.close()} className="rounded-md border border-border px-4 py-2">Close demo</button></header>
    <div className="p-4 sm:p-7">{session && <ServerControl key={session.id} serverId={session.id}/>}</div>
  </dialog>;
}

export function PanelTour() {
  const demo=useRef<PanelDemoHandle>(null);
  return <section id="panel-tour" className="rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/10 to-card p-6 sm:p-9">
    <p className="text-sm font-bold uppercase tracking-widest text-primary">Server control panel</p>
    <h2 className="mt-2 text-3xl font-bold">Run game night from the same place you play.</h2>
    <p className="mt-3 max-w-2xl text-muted-foreground">Players, Maps, Backups and Console are all in the panel. Try changing the map, kicking a player or restoring your settings.</p>
    <button type="button" className="mt-5 rounded-lg bg-primary px-5 py-3 font-bold text-primary-foreground" onClick={()=>demo.current?.open()}>Try the control panel</button>
    <p className="mt-2 text-xs text-muted-foreground">Sample data. Changes disappear when you close the demo.</p>
    <PanelDemo ref={demo}/>
  </section>;
}
