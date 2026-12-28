"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { TableKit } from "@tiptap/extension-table";
import Image from "@tiptap/extension-image";
import { BlogMarkdown } from "@/components/BlogMarkdown";
import { GUIDE_ACCEPT, GUIDE_LIMIT, importGuide } from "@/lib/guideImport";
import type { GuideTarget } from "./GuideButton";

export default function GuideEditor({ account, endpoint, editionSlug, initial, importing, close }: GuideTarget & {
  importing:boolean; close:(published:boolean)=>void;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const key = ["pb-guide",account,endpoint,editionSlug,initial?.id || "new"].join(":");
  const [draft] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      if (typeof saved?.title === "string" && typeof saved.body === "string") return saved as {title:string; body:string};
    } catch { /* local storage may be disabled */ }
    return null;
  });
  const [title,setTitle] = useState(draft?.title ?? initial?.title ?? "");
  const [body,setBody] = useState(draft?.body ?? initial?.body ?? "");
  const [preview,setPreview] = useState(false);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState(draft ? "Local draft restored." : "");
  const [location,setLocation] = useState<"Link"|"Image"|null>(null);
  const [address,setAddress] = useState("");
  const [local,setLocal] = useState<boolean | null>(draft ? true : null);
  const finished = useRef(false);
  const editor = useEditor({
    immediatelyRender:false,
    extensions:[StarterKit.configure({heading:{levels:[2,3]},link:{openOnClick:false,autolink:false}}),
      Markdown, TableKit, Image.configure({allowBase64:false})],
    editorProps:{attributes:{class:"pb-guide-prose",role:"textbox","aria-label":"Guide body","aria-multiline":"true"}},
    content:body, contentType:"markdown",
    onUpdate:({editor}) => setBody(editor.getMarkdown()),
  });
  useEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    return ()=>node.close();
  },[]);
  useEffect(()=>{
    function persist(report:boolean) {
      if(finished.current)return;
      try {
        if (!draft && title === (initial?.title ?? "") && body === (initial?.body ?? "")) localStorage.removeItem(key);
        else localStorage.setItem(key,JSON.stringify({title,body}));
        if(report)setLocal(true);
      } catch { if(report)setLocal(false); }
    }
    const timer=setTimeout(()=>persist(true),250);
    const flush=()=>persist(false);
    window.addEventListener("pagehide",flush);
    return ()=>{clearTimeout(timer);window.removeEventListener("pagehide",flush);};
  },[title,body,key,draft,initial]);
  function leave(discard=false,published=false){
    if(!discard && !published && (title || body || draft || initial)){
      try {
        if(title === (initial?.title ?? "") && body === (initial?.body ?? ""))localStorage.removeItem(key);
        else localStorage.setItem(key,JSON.stringify({title,body}));
      } catch {if(!window.confirm("This browser cannot save the draft. Close without saving?"))return;}
    }
    finished.current=true;
    if(discard || published)try {localStorage.removeItem(key);} catch {}
    close(published);
  }
  async function load(input:File){
    if(!editor || busy)return;
    if((body.trim() || title.trim()) && !window.confirm("Replace this draft with the imported file?"))return;
    setBusy(true);setNotice("Converting your guide…");
    try {
      const result=await importGuide(input);
      editor.commands.setContent(result.text,{contentType:"markdown"});
      setTitle(result.title);setBody(editor.getMarkdown());setPreview(false);
      setNotice("Imported " + input.name + ". Check headings and spacing before publishing. Embedded images are skipped.");
    } catch(e){setNotice(e instanceof Error ? e.message : "Couldn’t read the file. Try a text export.");}
    finally {setBusy(false);}
  }
  async function publish(){
    if(!editor || busy)return;
    setBusy(true);
    try {
      const res=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({title:title.trim(),body:body.trim(),editionSlug,guideId:initial?.id})});
      const data=await res.json();
      if(!res.ok || !data.success){setNotice(data.error || "Couldn’t publish this guide.");return;}
      leave(false,true);router.refresh();
    } catch {setNotice("Couldn’t reach PlayBound. Your draft is still here.");}
    finally {setBusy(false);}
  }
  const chars=body.trim().length;
  const invalid=title.trim().length<3?"Give your guide a title of at least 3 characters."
    : chars<20 || editor?.isEmpty?"Write at least 20 characters to publish."
    : chars>GUIDE_LIMIT?"Shorten your guide by "+(chars-GUIDE_LIMIT)+" characters.":"";
  const toolbar = editor && [
    ["Heading",()=>editor.chain().focus().toggleHeading({level:2}).run()],
    ["Subheading",()=>editor.chain().focus().toggleHeading({level:3}).run()],
    ["Bold",()=>editor.chain().focus().toggleBold().run()],
    ["Italic",()=>editor.chain().focus().toggleItalic().run()],
    ["Strike",()=>editor.chain().focus().toggleStrike().run()],
    ["Bullets",()=>editor.chain().focus().toggleBulletList().run()],
    ["Steps",()=>editor.chain().focus().toggleOrderedList().run()],
    ["Quote",()=>editor.chain().focus().toggleBlockquote().run()],
    ["Code",()=>editor.chain().focus().toggleCodeBlock().run()],
    ["Link",()=>{setLocation("Link");setAddress(editor.getAttributes("link").href || "");}],
    ["Image",()=>{setLocation("Image");setAddress("");}],
    ["Table",()=>editor.chain().focus().insertTable({rows:3,cols:2,withHeaderRow:true}).run()],
    ["+ Row",()=>editor.chain().focus().addRowAfter().run()],
    ["+ Column",()=>editor.chain().focus().addColumnAfter().run()],
    ["Remove table",()=>editor.chain().focus().deleteTable().run()],
    ["Undo",()=>editor.chain().focus().undo().run()],
    ["Redo",()=>editor.chain().focus().redo().run()],
  ] as const;
  return <dialog ref={dialog} className="pb-writer" aria-label={initial?"Edit guide":"Write a guide"}
    onCancel={e=>{e.preventDefault();if(!busy)leave();}}>
    <header><strong>{initial?"Edit guide":"Write a guide"}</strong>
      <button disabled={busy} onClick={()=>leave()}>{local?"Save and close":"Close"}</button></header>
    <div className="pb-writer-scroll">
      <fieldset disabled={busy || !editor}>
        <input type="file" hidden ref={file} accept={GUIDE_ACCEPT} onChange={e=>{
          const input=e.currentTarget.files?.[0];e.currentTarget.value="";if(input)void load(input);
        }}/>
        <div className="pb-guide-upload" data-import={importing}>
          <button onClick={()=>file.current?.click()}>Choose file</button>
          <span>Word (.docx), PDF with text, Markdown or TXT · 8 MB max</span>
        </div>
        {notice && <p role="status">{notice}</p>}
        <input className="pb-writer-title" aria-label="Guide title" value={title} onChange={e=>setTitle(e.target.value)}
          maxLength={150} placeholder="Give your guide a title" />
        <div hidden={preview}>
          <div role="group" aria-label="Format guide" className="pb-format">
            {toolbar?.map(([label,run])=><button key={label} onClick={()=>run()}>{label}</button>)}
          </div>
          {location && <form onSubmit={e=>{
            e.preventDefault(); if(!editor)return;
            if(!/^https:\/\/[^\s]+$/i.test(address)){setNotice("Enter a secure https link.");return;}
            const chain=editor.chain().focus();
            if(location==="Image")chain.setImage({src:address}).run();
            else if(editor.state.selection.empty && !editor.isActive("link"))
              chain.insertContent({type:"text",text:address,marks:[{type:"link",attrs:{href:address}}]}).run();
            else chain.extendMarkRange("link").setLink({href:address}).run();
            setLocation(null);setNotice("");
          }}>
            <input type="url" required placeholder="https://" aria-label={location+" address"} value={address} onChange={e=>setAddress(e.target.value)}/>
            <button>Insert {location.toLowerCase()}</button>
            {location==="Link" && <button type="button" onClick={()=>{editor?.chain().focus().unsetLink().run();setLocation(null);}}>Remove link</button>}
            <button type="button" onClick={()=>setLocation(null)}>Cancel</button>
          </form>}
          <EditorContent editor={editor}/>
        </div>
        {preview && <BlogMarkdown className="pb-guide-prose" content={body} />}
      </fieldset>
    </div>
    <footer>
      <span role="status">{invalid || (local===null?"Saving draft…":local?"Draft saved on this device":"Local saving unavailable")}</span>
      <button disabled={busy} onClick={()=>{if(window.confirm("Discard your local draft?"))leave(true);}}>Discard</button>
      <button disabled={busy} onClick={()=>setPreview(!preview)}>{preview?"Keep writing":"Preview"}</button>
      <button className="pb-publish" disabled={busy || !editor || !!invalid} onClick={()=>void publish()}>
        {initial?"Save changes":"Publish guide"}</button>
    </footer>
  </dialog>;
}
