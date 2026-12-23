"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Avatar } from "./ui/bits";

export function ProfilePicture({name,image,pending,rejected}:{
  name:string; image:string|null; pending:boolean; rejected:boolean;
}) {
  const router=useRouter();
  const input=useRef<HTMLInputElement>(null);
  const [file,setFile]=useState<File>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const preview=useRef<HTMLImageElement>(null);
  function choose(chosen?:File){
    setMessage("");setError("");
    if(chosen && (chosen.size>4_000_000 || !["image/jpeg","image/png","image/webp"].includes(chosen.type))){
      setError("Choose a JPEG, PNG or WebP under 4 MB.");
      setFile(undefined);
      if(input.current)input.current.value="";
      return;
    }
    setFile(chosen);
  }
  useEffect(()=>{
    if(!file || !preview.current)return;
    const url=URL.createObjectURL(file);
    preview.current.src=url;
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  async function save(action:"submit"|"cancel"|"remove"){
    if(action==="remove" && !confirm("Remove your profile picture and any pending upload?"))return;
    setBusy(true);setError("");setMessage("");
    try{
      const res=await fetch("/api/me/avatar"+(action==="cancel"?"?pending=1":""),action==="submit"?
        {method:"POST",body:file}:{method:"DELETE"});
      if(!res.ok)throw Error((await res.json().catch(()=>null))?.error || "Couldn’t update your picture. Try again.");
      setFile(undefined);
      if(input.current)input.current.value="";
      setMessage(action==="submit"?"Picture submitted for review.":action==="cancel"?"Submission canceled.":"Picture removed.");
      router.refresh();
    }catch(e){setError(e instanceof Error?e.message:"Try again.")}
    finally{setBusy(false)}
  }
  return <section className="my-5 border-y border-border py-5">
    <h3 className="font-bold">Profile picture</h3>
    <p className="my-2 text-sm text-muted-foreground">Pictures appear publicly after an admin approves them. Choose a still JPEG, PNG or WebP under 4 MB. We crop it to a square.</p>
    <div className="flex flex-wrap items-center gap-4">
      {file ? <img ref={preview} alt="Selected picture preview" className="size-20 rounded-full object-cover"/> :
        <Avatar name={name} image={image} size="xl" hue={265}/>}
      <div className="min-w-0 flex-1 basis-56 space-y-3">
        <input type="file" ref={node=>{
            input.current=node;
            if(!file && node?.files?.[0])choose(node.files[0]);
          }} disabled={busy} accept="image/jpeg,image/png,image/webp" aria-label="Choose profile picture"
          className="w-full text-sm file:mr-2 file:rounded-lg file:bg-secondary file:px-3 file:py-2 file:font-semibold"
          onChange={e=>choose(e.target.files?.[0])}/>
        <div className="flex flex-wrap items-center gap-3 text-sm font-bold">
          {file && <button disabled={busy} type="button" onClick={()=>save("submit")} className="rounded-full bg-primary px-4 py-2 text-primary-foreground">{busy?"Saving…":pending?"Replace submission":"Submit for review"}</button>}
          {pending && <button disabled={busy} type="button" onClick={()=>save("cancel")}>Cancel submission</button>}
          {image && <button disabled={busy} type="button" onClick={()=>save("remove")}>Remove picture</button>}
        </div>
      </div>
    </div>
    <p role="status" className="mt-2 text-sm text-primary">{message || (pending?"Awaiting review. Your existing picture stays visible.":rejected?"Your last submission was declined. Choose another picture.":"")}</p>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </section>;
}
