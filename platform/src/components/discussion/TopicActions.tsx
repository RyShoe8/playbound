"use client";
import { PremiumSelect } from "@/components/ui/PremiumSelect";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getRecaptchaToken } from "@/lib/recaptchaClient";
import { REPORT_REASONS } from "@/lib/discussion/reportConstants";
import { useTelemetry } from "@/lib/telemetry";

export function ReportButton({
  targetType,
  targetId,
}: {
  targetType: "topic" | "reply";
  targetId: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<(typeof REPORT_REASONS)[number]>("spam");
  const [details, setDetails] = useState("");
  const [msg, setMsg] = useState("");
  const { track } = useTelemetry();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    const recaptchaToken = await getRecaptchaToken("discussion_report");
    const res = await fetch("/api/community/reports", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        targetType,
        targetId,
        reason,
        details: details || undefined,
        recaptchaToken: recaptchaToken ?? undefined,
      }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok) {
      void track("discussion_report", { topicId: targetId, reason });
      setOpen(false);
      setMsg("Report submitted. Thank you.");
    } else {
      setMsg(data?.error ?? "Could not submit report.");
    }
  }

  if (!open) {
    return (
      <span className="inline-flex items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="text-xs font-semibold text-muted-foreground hover:text-foreground"
        >
          Report
        </button>
        {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
      </span>
    );
  }

  return (
    <form onSubmit={submit} className="mt-2 space-y-2 rounded-lg border border-border bg-secondary/40 p-3 text-sm">
      <PremiumSelect
        value={reason}
        onChange={(e) => setReason(e.target.value as typeof reason)}
        className="h-8 w-full rounded border border-input bg-background px-2 text-xs"
      >
        {REPORT_REASONS.map((r) => (
          <option key={r} value={r}>
            {r.replace(/_/g, " ")}
          </option>
        ))}
      </PremiumSelect>
      <textarea
        value={details}
        onChange={(e) => setDetails(e.target.value)}
        placeholder="Optional details"
        rows={2}
        className="w-full rounded border border-input bg-background px-2 py-1 text-xs"
      />
      {msg && <p className="text-xs text-destructive">{msg}</p>}
      <div className="flex gap-2">
        <button type="submit" className="rounded-full bg-destructive px-3 py-1 text-xs font-bold text-white">
          Submit report
        </button>
        <button type="button" onClick={() => setOpen(false)} className="text-xs text-muted-foreground">
          Cancel
        </button>
      </div>
    </form>
  );
}

export function ReplyComposer({
  topicId,
  gameSlug,
  loginCallbackUrl,
  isSignedIn,
  locked,
  quotedReplyId,
  onClearQuote,
}: {
  topicId: string;
  gameSlug?: string | null;
  loginCallbackUrl?: string;
  isSignedIn: boolean;
  locked: boolean;
  quotedReplyId?: string | null;
  onClearQuote?: () => void;
}) {
  const router = useRouter();
  const { track } = useTelemetry();
  const [body, setBody] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const [message, setMessage] = useState("");
  const signInHref = `/login?callbackUrl=${encodeURIComponent(
    loginCallbackUrl || (gameSlug ? `/games/${gameSlug}/discussion` : "/")
  )}`;

  if (!isSignedIn) {
    return (
      <p className="text-sm text-muted-foreground">
        <Link prefetch={false} rel="nofollow" href={signInHref} className="font-semibold text-primary hover:underline">
          Sign in
        </Link>{" "}
        to reply.
      </p>
    );
  }

  if (locked) {
    return <p className="text-sm text-muted-foreground">This discussion is locked.</p>;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("busy");
    try {
      const res = await fetch(`/api/discussions/${topicId}/replies`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body, quotedReplyId: quotedReplyId || undefined }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        void track("discussion_reply", { topicId, gameId: gameSlug || undefined });
        setBody("");
        onClearQuote?.();
        setState("idle");
        router.refresh();
      } else {
        setState("error");
        setMessage(data?.error ?? "Something went wrong.");
      }
    } catch {
      setState("error");
      setMessage("Couldn't reach the server.");
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2 rounded-xl border border-border bg-card p-4">
      {quotedReplyId && (
        <p className="text-xs text-muted-foreground">
          Replying to this comment.{" "}
          <button type="button" onClick={onClearQuote} className="font-semibold text-primary">
            Cancel
          </button>
        </p>
      )}
      <textarea
        required
        minLength={5}
        rows={4}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Write a reply. Markdown is supported."
        className="w-full resize-y rounded-lg border border-input bg-secondary/50 px-3 py-2 text-sm"
      />
      {state === "error" && <p className="text-xs text-destructive">{message}</p>}
      <button
        type="submit"
        disabled={state === "busy"}
        className="rounded-full bg-primary px-5 py-2 text-sm font-bold text-primary-foreground disabled:opacity-60"
      >
        {state === "busy" ? "Posting…" : "Write a reply"}
      </button>
    </form>
  );
}

export function VoteButtons({targetType,targetId,score,vote,own,canVote,onVote}:{
  targetType:"topic"|"reply";targetId:string;score:number;vote:number;own:boolean;canVote:boolean;onVote:(value:number)=>void;
}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const {track}=useTelemetry();
  async function choose(direction:number){
    setBusy(true);setError("");
    const value=vote===direction?0:direction;
    try{
      const res=await fetch("/api/community/reactions",{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({targetType,targetId,value})});
      if(!res.ok){setError((await res.json().catch(()=>null))?.error||"Couldn’t vote.");return;}
      onVote(value);
      if(value===1)void track("discussion_upvote",{topicId:targetId,targetType});
    }catch{setError("Couldn’t reach PlayBound. Try again.")}
    finally{setBusy(false)}
  }
  const button=(v:number,label:string)=>!own&&<button type="button" aria-label={label} aria-pressed={vote===v}
    title={canVote?label:"Sign in to vote"} disabled={busy||!canVote} onClick={()=>choose(v)}
    className="inline-flex size-8 items-center justify-center rounded-full text-lg font-bold hover:bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground disabled:opacity-50">{v===1?"↑":"↓"}</button>;
  return <span className="inline-flex flex-wrap items-center gap-1 rounded-full bg-secondary text-sm">
    {button(1,"Upvote")}<span className="px-1 font-semibold tabular-nums" aria-label={score+" points"}>{score}{own?" points":""}</span>{button(-1,"Downvote")}
    {error&&<span role="alert" className="text-xs text-destructive">{error}</span>}
  </span>
}

export function ReplyManagement({replyId,body}:{replyId:string;body:string}){
  const router=useRouter();
  const [mode,setMode]=useState<"edit"|"delete"|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [draft,setDraft]=useState(body);
  async function submit(e:React.FormEvent){
    e.preventDefault();
    setBusy(true);setError("");
    try{
      const res=await fetch("/api/discussion-replies/"+replyId,mode==="delete"?{method:"DELETE"}:
        {method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({body:draft})});
      if(!res.ok){setError((await res.json().catch(()=>null))?.error||"Unable to save.");return;}
      setMode(null);router.refresh();
    }catch{setError("Couldn’t reach PlayBound. Try again.")}
    finally{setBusy(false)}
  }
  return mode?<form onSubmit={submit} className="w-full space-y-2">
    {mode==="edit"?<textarea className="w-full rounded-md border bg-background p-3" rows={4} required minLength={5} maxLength={10000}
      aria-label="Edit reply" value={draft} onChange={e=>setDraft(e.target.value)}/>:<p>Delete this comment? Other replies will remain.</p>}
    {error&&<p role="alert">{error}</p>}
    <button type="submit" disabled={busy} className="mr-4 font-bold text-primary">{mode==="edit"?"Save changes":"Delete comment"}</button>
    <button type="button" disabled={busy} onClick={()=>{setMode(null);setDraft(body);setError("")}}>Cancel</button>
  </form>:<>
    <button type="button" onClick={()=>setMode("edit")}>Edit</button>
    <button type="button" onClick={()=>setMode("delete")}>Delete</button>
  </>;
}

export function AcceptSolutionButton({ replyId }: { replyId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function accept() {
    setBusy(true);
    await fetch(`/api/discussion-replies/${replyId}/accept`, { method: "POST" });
    setBusy(false);
    router.refresh();
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={accept}
      className="text-xs font-semibold text-emerald-600 hover:underline disabled:opacity-60"
    >
      Mark as solution
    </button>
  );
}
