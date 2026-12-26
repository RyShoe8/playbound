"use client";

import {MultiPassBadge} from "@/components/MultiPassBadge";
import { useState } from "react";
import {flattenThread,type ThreadOrder} from "@/lib/discussion/thread";
import type {ThreadData} from "@/lib/discussion/participants";
import Link from "next/link";
import { Avatar, Badge } from "@/components/ui/bits";
import { MarkdownBody } from "@/components/discussion/MarkdownBody";
import {
  AcceptSolutionButton,
  VoteButtons,
  ReplyManagement,
  ReplyComposer,
  ReportButton,
} from "@/components/discussion/TopicActions";
import { CATEGORY_META, categorySupportsSolved, type DiscussionCategory } from "@/lib/discussion/categories";
import { formatRelative } from "@/lib/discussion/formatRelative";
import { cn } from "@/lib/utils";

function hueFromName(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h + name.charCodeAt(i) * 17) % 360;
  return h;
}

export type TopicView = {
  _id: string;
  gameSlug?: string | null;
  editionSlug?: string | null;
  modSlug?: string | null;
  gearSlug?: string | null;
  gearCategory?: string | null;
  slug: string;
  title: string;
  body: string;
  category: DiscussionCategory;
  tags: string[];
  hasSpoilers?: boolean;
  status: string;
  isPinned: boolean;
  isSolved: boolean;
  acceptedReplyId?: string | null;
  authorId: string;
  authorUsername: string;
  createdAt: string | Date;
  replyCount: number;
  viewCount: number;
};

export type ReplyView = {
  _id: string;
  body: string;
  authorId: string;
  authorUsername: string;
  createdAt: string | Date;
  status: string;
  isAcceptedSolution: boolean;
  quotedReplyId?: string | null;
  replyToUsername?: string | null;
};

export function TopicThread({
  gameTitle,
  community,
  topic,
  replies,
  accepted,
  isSignedIn,
  isAdmin,
  canAccept,
}: {
  gameTitle: string;
  community: ThreadData;
  topic: TopicView;
  replies: ReplyView[];
  accepted: ReplyView | null;
  isSignedIn: boolean;
  isAdmin: boolean;
  canAccept: boolean;
}) {
  const [quoteId, setQuoteId] = useState<string | null>(null);
  const [order,setOrder]=useState<ThreadOrder>("old");
  const [closed,setClosed]=useState(new Set<string>());
  const [changes,setChanges]=useState<Record<string,number>>({});
  const scores={...community.scores};
  for(const [id,vote] of Object.entries(changes))
    scores[id]=(scores[id]??0)+vote-(community.votes[id]??0);
  const rows=flattenThread(replies,order,scores,closed);
  function votes(post:ReplyView|TopicView,type:"reply"|"topic"){
    const id=post._id;
    return <VoteButtons targetId={id} targetType={type} own={community.viewer===post.authorId}
      score={scores[id]??0} vote={changes[id]??community.votes[id]??0} canVote={isSignedIn}
      onVote={v=>setChanges(old=>({...old,[id]:v}))}/>;
  }
  function toggle(id:string) {
    setClosed(old=>{
      const next=new Set(old);
      if(!next.delete(id))next.add(id);
      return next;
    });
  }
  const cat = CATEGORY_META[topic.category];
  const root = topic.gearSlug
    ? `/gear/${(topic.gearCategory || "gear").toLowerCase()}/${topic.gearSlug}`
    : topic.modSlug
      ? `/mods/${topic.modSlug}`
      : `/games/${topic.gameSlug}`+(topic.editionSlug?`/editions/${topic.editionSlug}`:"");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <nav className="text-sm text-muted-foreground">
        <Link href={root} className="hover:text-foreground">
          {gameTitle}
        </Link>
        {" › "}
        <Link href={`${root}?tab=discussion`} className="hover:text-foreground">
          Discussion
        </Link>
        {" › "}
        <span className="text-foreground">{cat?.label ?? topic.category}</span>
      </nav>

      <div>
        <div className="flex flex-wrap items-center gap-2">
          {topic.isSolved && (
            <Badge tone="brand" className="!bg-emerald-600 !text-white">
              Solved
            </Badge>
          )}
          {topic.isPinned && <Badge tone="outline">Pinned</Badge>}
          {topic.status === "locked" && <Badge tone="outline">Locked</Badge>}
          <Badge tone="neutral">{cat?.shortLabel}</Badge>
        </div>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">{topic.title}</h1>
        {topic.tags?.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {topic.tags.map((t) => (
              <span key={t} className="rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground">
                {t}
              </span>
            ))}
          </div>
        )}
      </div>

      <PostCard
        username={topic.authorUsername}
        image={community.photos[topic.authorId]}
        date={topic.createdAt}
        body={topic.body}
        spoilers={topic.hasSpoilers}
        footer={
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="text-xs font-semibold text-muted-foreground hover:text-foreground"
              onClick={() => {
                const el = document.getElementById("reply-composer");
                el?.scrollIntoView({ behavior: "smooth" });
                el?.querySelector("textarea")?.focus({preventScroll:true});
              }}
            >
              Reply
            </button>
            {votes(topic,"topic")}
            {isSignedIn && <ReportButton targetType="topic" targetId={String(topic._id)} />}
            {isAdmin && (
              <AdminModerate topicId={String(topic._id)} isPinned={topic.isPinned} status={topic.status} />
            )}
          </div>
        }
      />

      {accepted && (
        <section className="rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-4">
          <p className="mb-3 text-xs font-semibold tracking-wide text-emerald-700 uppercase dark:text-emerald-400">
            Accepted solution
          </p>
          <PostCard
            username={accepted.authorUsername}
            image={community.photos[accepted.authorId]}
            date={accepted.createdAt}
            body={accepted.body}
            highlight
          />
        </section>
      )}

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">
          Replies{" "}
          <span className="text-sm font-normal text-muted-foreground">({topic.replyCount})</span>
        </h2>
        <select aria-label="Sort replies" value={order} onChange={e=>setOrder(e.target.value as ThreadOrder)}
          className="rounded-lg border border-border bg-secondary px-3 py-2 text-sm font-semibold">
          <option value="old">Oldest first</option><option value="new">Newest first</option><option value="top">Top comments</option>
        </select>
        </div>
        {replies.length === 0 ? (
          <p className="text-sm text-muted-foreground">No replies yet.</p>
        ) : (
          rows.map(({comment:r,depth,descendants}) => (
            <div key={r._id} id={"comment-"+r._id} className="scroll-mt-24 space-y-2 target:rounded-xl target:ring-2 target:ring-primary"
              style={{marginInlineStart:Math.min(depth,5)+"em",fontSize:"clamp(8px, 2vw, 24px)"}}>
              <div className={cn("space-y-2 text-base",depth>0&&"border-l-2 border-primary/25 pl-2 sm:pl-3")}>
                <PostCard username={r.authorUsername} image={community.photos[r.authorId]}
                  date={r.createdAt} body={r.body} edited={r.status==="edited"}
                  quoteLabel={r.replyToUsername?`Replying to @${r.replyToUsername}`:undefined}
                  collapsed={closed.has(r._id)} disclosure={<button type="button" aria-expanded={!closed.has(r._id)}
                    onClick={()=>toggle(r._id)} className="ml-auto rounded-lg p-2 text-xs font-semibold text-muted-foreground hover:bg-secondary">
                    {closed.has(r._id)?"Expand"+(descendants?" ("+descendants+")":""):"Collapse"}
                  </button>}
                  footer={<div className="flex flex-wrap items-center gap-3 text-sm font-semibold text-muted-foreground">
                    {votes(r,"reply")}
                    {topic.status!=="locked"&&<button type="button" className="hover:text-primary"
                      aria-expanded={quoteId===r._id} onClick={()=>setQuoteId(quoteId===r._id?null:r._id)}>Reply</button>}
                    <a href={"#comment-"+r._id} className="hover:underline">Permalink</a>
                    {canAccept&&categorySupportsSolved(topic.category)&&!r.isAcceptedSolution&&<AcceptSolutionButton replyId={r._id}/>}
                    {r.isAcceptedSolution&&<span className="text-emerald-600">Solution</span>}
                    {isSignedIn && community.viewer!==r.authorId && <ReportButton targetType="reply" targetId={r._id}/>}
                    {(isAdmin || (community.viewer===r.authorId&&topic.status!=="locked"))&&<ReplyManagement replyId={r._id} body={r.body}/>}
                  </div>}
                />
                {quoteId===r._id&&!closed.has(r._id)&&<ReplyComposer topicId={topic._id} gameSlug={topic.gameSlug}
                  loginCallbackUrl={root+"?tab=discussion"} isSignedIn={isSignedIn} locked={topic.status==="locked"}
                  quotedReplyId={r._id} onClearQuote={()=>setQuoteId(null)}/>}
              </div>
            </div>
          ))
        )}
      </section>

      <div id="reply-composer">
        <ReplyComposer
          topicId={String(topic._id)}
          gameSlug={topic.gameSlug}
          loginCallbackUrl={`${root}?tab=discussion`}
          isSignedIn={isSignedIn}
          locked={topic.status === "locked"}
        />
      </div>
    </div>
  );
}

function PostCard({
  username,
  image,
  disclosure,
  collapsed,
  date,
  body,
  spoilers,
  footer,
  highlight,
  edited,
  quoteLabel,
}: {
  username: string;
  image?:string;
  disclosure?:React.ReactNode;
  collapsed?:boolean;
  date: string | Date;
  body: string;
  spoilers?: boolean;
  footer?: React.ReactNode;
  highlight?: boolean;
  edited?: boolean;
  quoteLabel?: string;
}) {
  return (
    <article
      className={cn(
        "rounded-xl border border-border bg-card p-4",
        highlight && "border-emerald-500/30"
      )}
    >
      <div className="flex items-center gap-3">
        <Avatar image={image} name={username} hue={hueFromName(username)} size="sm" />
        <div>
          <p className="text-sm font-bold"><Link href={"/users/"+encodeURIComponent(username)} className="hover:underline">{username}</Link><MultiPassBadge name={username}/></p>
          <p className="text-xs text-muted-foreground">
            {formatRelative(date)}
            {edited ? " · edited" : ""}
          </p>
        </div>
        {disclosure}
      </div>
      {!collapsed&&<>
      {quoteLabel && (
        <p className="mt-2 text-xs font-medium text-muted-foreground">{quoteLabel}</p>
      )}
      <div className="mt-3">
        <MarkdownBody content={body} spoilers={spoilers} />
      </div>
      {footer && <div className="mt-3 border-t border-border pt-3">{footer}</div>}
      </>}
    </article>
  );
}

function AdminModerate({
  topicId,
  isPinned,
  status,
}: {
  topicId: string;
  isPinned: boolean;
  status: string;
}) {
  const [msg, setMsg] = useState("");

  async function act(action: string) {
    setMsg("");
    const res = await fetch(`/api/admin/community/topics/${topicId}/moderate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await res.json().catch(() => null);
    setMsg(res.ok ? `Done: ${action}` : data?.error ?? "Failed");
    if (res.ok) window.location.reload();
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" className="text-xs font-semibold text-primary" onClick={() => act(isPinned ? "unpin" : "pin")}>
        {isPinned ? "Unpin" : "Pin"}
      </button>
      <button
        type="button"
        className="text-xs font-semibold text-primary"
        onClick={() => act(status === "locked" ? "unlock" : "lock")}
      >
        {status === "locked" ? "Unlock" : "Lock"}
      </button>
      <button type="button" className="text-xs font-semibold text-destructive" onClick={() => act("remove")}>
        Remove
      </button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
