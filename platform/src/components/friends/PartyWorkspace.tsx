"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { create } from "zustand";
import { inPreview } from "@/lib/preview";
import { refreshPartyAndFriends, usePartyStore } from "@/stores/partyStore";
import type { PartyGameOption } from "./PartyView";

const PartyView = dynamic(() => import("./PartyView").then(m => m.PartyView));
const CreatePartyPanel = dynamic(() => import("./CreatePartyPanel").then(m => m.CreatePartyPanel));

type PartyRequest = { collapsed?: boolean; path: string; href: string; origin: HTMLElement | null };
const useRequest = create<{ current: PartyRequest | null }>(() => ({current: null}));

export function showParty(href: string) {
  useRequest.setState({ current: {
    path: location.pathname, href,
    origin: document.activeElement instanceof HTMLElement ? document.activeElement : null,
  } });
}

function supported(path: string) {
  return inPreview("party") && (["/", "/library", "/multiplayer"].includes(path) || path.startsWith("/games/"));
}

/** Keep the real destination for guests, new tabs and recovery. */
export function PartyLink({ href, children, className, title }: {
  href: string; children: ReactNode; className?: string; title?: string;
}) {
  const {status} = useSession();
  const path = usePathname();
  return <Link href={href} className={className} title={title} onNavigate={event => {
    if (status !== "authenticated" || !supported(path)) return;
    event.preventDefault();
    showParty(href);
  }}>{children}</Link>;
}

export function PartyWorkspace() {
  const path = usePathname();
  const { data } = useSession();
  const owner = data?.user?.id;
  const request = useRequest(s => s.current);
  const active = usePartyStore(s => s.activeParty);
  const party = active?.status !== "ended" && active?.members.some(m => m.userId === owner) ? active : null;
  // Discard transient UI on navigation and account changes. The party itself
  // and its polling are owned by PartySyncProvider, including while collapsed.
  const previousOwner = useRef(owner);
  useEffect(() => {
    if (request && (request.path !== path || previousOwner.current !== owner)) {
      useRequest.setState({current:null});
    }
    previousOwner.current = owner;
  }, [path, owner, request]);
  if (!owner || !supported(path)) return null;
  return <>
    {request?.path === path && <OpenParty key={owner} request={request} party={party} />}
    {party && (!request || request.collapsed) && <div className="mx-4 mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3">
    <strong>{party.name || party.gameTitle || "Your party"}</strong>
    <span className="text-sm">{party.members.length} / {party.maxSize} players</span>
    <button className="ml-auto font-semibold text-primary" onClick={() => showParty("/friends?party="+party.id)}>Return to party</button>
  </div>}
  </>;
}

function OpenParty({request, party}: {request: PartyRequest; party: ReturnType<typeof usePartyStore.getState>["activeParty"]}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [games,setGames] = useState<PartyGameOption[] | null>(null);
  const [failed,setFailed] = useState(false);
  const [attempt,setAttempt] = useState(0);
  const params = new URL(request.href, location.origin).searchParams;
  const slug = params.get("game");
  const game = games?.find(g => g.slug === slug);
  const hadParty = useRef(Boolean(party));
  function close() {
    useRequest.setState({current:party ? {...request, collapsed:true} : null});
    if (request.origin?.isConnected) request.origin.focus();
  }
  useEffect(() => {
    if (request.collapsed) return;
    heading.current?.focus();
    heading.current?.scrollIntoView({block:"center"});
  }, [request]);
  useEffect(() => {
    if (party) hadParty.current = true;
    else if (hadParty.current) useRequest.setState({current:null});
  }, [party]);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    void Promise.all([
      fetch("/api/party-games", {cache:"no-store",signal}).then(async res => {
        if (!res.ok) throw Error();
        return await res.json() as PartyGameOption[];
      }),
      refreshPartyAndFriends(),
    ]).then(([options]) => {
      if (!signal.aborted) setGames(options);
    }).catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);
  return <section hidden={request.collapsed} className="mx-4 mt-4 space-y-4 rounded-xl border border-border bg-card p-4" aria-labelledby="party-workspace-heading">
    <div className="flex flex-wrap items-center gap-4">
      <h2 ref={heading} tabIndex={-1} className="mr-auto text-lg font-bold" id="party-workspace-heading">
        {party ? "Your party" : game ? "Start a party for "+game.title : "Start a party"}
      </h2>
      <Link href={party ? "/friends?party="+party.id : request.href} className="underline">Open full view</Link>
      <button type="button" className="rounded-lg border border-border px-3 py-2" onClick={close}>{party ? "Collapse" : "Close"}</button>
    </div>
    {failed ? <p role="alert">Couldn’t load party options. <button className="underline" onClick={() => {setFailed(false); setAttempt(n=>n+1);}}>Retry</button></p>
      : !games ? <p role="status">Loading party options…</p>
      : party ? <PartyView key={party.id} party={party} games={games}/>
      : (slug && !game) || params.has("party") || request.href.startsWith("/party/") ? <p>Party information has changed. Open the full view to continue.</p>
      : <CreatePartyPanel key={request.href} gameSlug={game?.slug} editionSlug={params.get("edition") || undefined}
          playerLimit={Math.min(8, game?.maxPlayers || 8)} />}
  </section>;
}
