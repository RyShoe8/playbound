"use client";
import { useState } from "react";
import dynamic from "next/dynamic";
import { Pencil, Upload } from "@/components/icons";

const Editor = dynamic(() => import("./GuideEditor"), { ssr:false, loading:() => <span role="status">Opening editor…</span> });

export type GuideTarget = {
  account: string;
  endpoint: string;
  editionSlug?: string;
  initial?: {id:string; title:string; body:string};
};

export function GuideButton(props: GuideTarget) {
  const [mode, setMode] = useState<"write" | "import" | null>(null);
  const [saved, setSaved] = useState(false);
  function open(mode:"write"|"import") {
    setSaved(false);
    setMode(mode);
  }
  return <div className="pb-guide-actions">
    {saved && <span role="status">{props.initial ? "Changes saved" : "Guide published"}</span>}
    <button type="button" className="game-tool game-tool-main" onClick={()=>open("write")}>
      <Pencil />{props.initial ? "Edit guide" : "Write a guide"}</button>
    {!props.initial && <button type="button" className="game-tool" onClick={()=>open("import")}><Upload /> Import file</button>}
    {mode && <Editor {...props} importing={mode==="import"} close={published=>{ setMode(null); setSaved(published); }} />}
  </div>;
}
