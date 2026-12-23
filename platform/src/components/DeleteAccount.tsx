"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";
import { Trash2 } from "@/components/icons";

type Feedback = {error?:string; label?:string; href?:string; sent?:boolean; queued?:boolean};

export function DeleteAccount() {
  const [step,setStep] = useState<"closed"|"review"|"code"|"done">("closed");
  const [code,setCode] = useState("");
  const [confirmed,setConfirmed] = useState(false);
  const [busy,setBusy] = useState(false);
  const [feedback,setFeedback] = useState<Feedback>({});

  async function submit(remove:boolean) {
    if (busy) return;
    setBusy(true);
    setFeedback({});
    try {
      const res = await fetch("/api/account/delete",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify(remove ? {action:"delete",code,confirmed} : {action:"send"}),
      });
      const data:Feedback = await res.json();
      if (!res.ok) { setFeedback(data); return; }
      if (data.queued) {
        setStep("done");
        await signOut({redirect:false}).catch(()=>undefined);
      } else if (data.sent) {
        setCode(""); setConfirmed(false); setStep("code"); setFeedback(data);
      }
    } catch {
      setFeedback({error:"We couldn’t confirm your request. Check your connection and try again."});
    } finally { setBusy(false); }
  }

  const button="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border px-4 text-sm font-semibold disabled:opacity-50";
  return <section id="delete-account" className="space-y-3 rounded-xl border border-border bg-card p-5 text-sm leading-relaxed">
    <h2 className="flex items-center gap-2 text-lg font-bold"><Trash2 size={18} aria-hidden/>Delete account</h2>
    {step==="done" ? <p role="status">Your account is closed. We’ve queued your data for permanent deletion.</p> : <>
      <p>We’ll delete your PlayBound profile, friends list, library, posts, reviews and cloud saves. We’ll disconnect your devices and linked accounts. Your local files and accounts with other services stay yours.</p>
      {step==="closed" ? <button type="button" className={button+" text-destructive"} onClick={()=>setStep("review")}>Delete my account</button> :
        <form className="space-y-4" onSubmit={e=>{e.preventDefault();void submit(step==="code");}}>
          <p className="font-semibold">Save a copy of anything you want to keep. You can’t undo this.</p>
          <p>We’ll sign you out right away. Deletion starts in about 20 minutes. Other players can keep shared worlds and match results without your account attached. Copies they’ve saved, payment records, moderation logs and backups may remain.</p>
          {step==="code" ? <>
            <label className="block font-semibold">Code from your email
              <input required autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false}
                className="mt-2 block w-full max-w-xs rounded-lg border border-border bg-background px-3 py-3 font-mono text-base uppercase tracking-widest"
                value={code} onChange={e=>setCode(e.target.value.replace(/\s/g,""))} maxLength={12} pattern="[0-9a-fA-F]{12}" />
            </label>
            <p role="status" className="text-muted-foreground">{feedback.sent && "Check your inbox. "}The 12-character code expires in 10 minutes. <button type="button" disabled={busy} onClick={()=>void submit(false)} className="font-semibold text-primary underline">Send a new code</button></p>
            <label className="flex items-start gap-3"><input type="checkbox" required className="mt-1 size-4 shrink-0" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I understand this permanently deletes my account and data.</label>
          </> : <p>We’ll email you a code to confirm it’s you. Sending the code leaves your account unchanged.</p>}
          {feedback.error && <p role="alert">{feedback.error} {feedback.href && <a className="font-bold text-primary underline" href={feedback.href}>{feedback.label}</a>}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} disabled={busy} onClick={()=>{setStep("closed"); setCode(""); setFeedback({}); setConfirmed(false);}}>Cancel</button>
            <button type="submit" className={button+(step==="code"?" bg-red-700 text-white":" bg-secondary")} disabled={busy || (step==="code" && (!confirmed || code.length!==12))}>
              {busy?"Please wait…":step==="code"?"Permanently delete my account":"Email me a code"}
            </button>
          </div>
        </form>}
    </>}
  </section>;
}
