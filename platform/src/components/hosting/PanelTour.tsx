"use client";
import {getImageProps} from "next/image";
import {useEffect,useImperativeHandle,useMemo,useRef,useState,type Ref} from "react";
import {showcaseHtml,wireShowcase} from "@/lib/dedicatedHosting/panelShowcase";
import type {PlannerData} from "@/lib/dedicatedHosting/plannerData";
import {canOptimizeImage} from "@/lib/imageHosts";
import {panelIcon} from "./panelIcons";
import "./servers-page.css";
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

const VIDEO = {src: "/hosting/control-panel.mp4", poster: "/hosting/control-panel.jpg"};
const image = (src: string) => getImageProps({src, alt: "", width: 64, height: 84, unoptimized: !canOptimizeImage(src)}).props.src;

/** The film, the features and what each game supports. The launcher shows the same section. */
export function PanelTour({data}: {data?: PlannerData}) {
  const demo=useRef<PanelDemoHandle>(null);
  const root=useRef<HTMLDivElement>(null);
  const html=useMemo(()=>({__html: showcaseHtml(data ?? {}, {icon: panelIcon, image, video: VIDEO})}),[data]);
  useEffect(()=>wireShowcase(root.current!,{open:()=>demo.current?.open()}),[html]);
  return <><div ref={root} dangerouslySetInnerHTML={html}/><PanelDemo ref={demo}/></>;
}
