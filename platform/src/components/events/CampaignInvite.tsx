"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export async function campaignRequest<T>(body: object): Promise<T> {
  const response = await fetch("/api/campaigns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(Error(data.error || "Campaign service unavailable."), { status: response.status });
  return data;
}

type FriendRow = { id: string; username: string };

/** The organizer brings people in between missions: one friend at a time, or anyone with the link. */
export function InvitePlayers({ id, part, roomId, startOpen = false }: { startOpen?: boolean; id?: string | null; part: string; /** Invite to this party room instead. */ roomId?: string }) {
  const [open, setOpen] = useState(startOpen);
  const [friends, setFriends] = useState<FriendRow[]>();
  const [invited, setInvited] = useState<string[]>([]);
  const [link, setLink] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void fetch("/api/friends", { signal: controller.signal, cache: "no-store" })
      .then(async response => setFriends(response.ok ? (await response.json()).friends : []))
      .catch(() => { if (!controller.signal.aborted) setFriends([]); });
    return () => controller.abort();
  }, [open]);

  async function share() {
    try {
      const url = location.origin + (roomId ? "/party/" + roomId : (await campaignRequest<{ path: string }>({ action: "invite", id })).path);
      setLink(url);
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title: "Join my campaign on PlayBound", url }).catch(() => { /* The link stays on screen. */ });
        setNotice("");
      } else {
        await navigator.clipboard.writeText(url).then(() => setNotice("Link copied."), () => setNotice(""));
      }
    } catch (error) { setNotice((error as Error).message); }
  }
  async function invite(friend: FriendRow) {
    try {
      if (roomId) {
        const response = await fetch(`/api/parties/${roomId}/invite`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ friendIds: [friend.id] }) });
        const failed = response.ok ? (await response.json()).results?.[0]?.error : "Couldn’t send the invite. Try again.";
        if (failed) throw Error(failed);
      } else await campaignRequest({ action: "invite", id, friendId: friend.id });
      setInvited(list => [...list, friend.id]);
      setNotice(friend.username + " has been invited.");
    } catch (error) { setNotice((error as Error).message); }
  }
  if (!open) return <button type="button" onClick={() => setOpen(true)}>Invite players</button>;
  return <div className="pb-campaign-invite" role="group" aria-label="Invite players">
    <p>{roomId ? <>Friends you invite come straight to this room.</> : <>Anyone who joins starts with your next {part}. Earlier results stay with the people who played them.</>}</p>
    <button type="button" onClick={() => void share()}>Share a link</button>
    {link && <input readOnly aria-label="Campaign invite link" value={link} onFocus={event => event.currentTarget.select()} />}
    {friends?.map(friend => <button type="button" key={friend.id} disabled={invited.includes(friend.id)} onClick={() => void invite(friend)}>
      {invited.includes(friend.id) ? friend.username + " invited" : "Invite " + friend.username}</button>)}
    {friends?.length === 0 && <small>Friends you add on PlayBound appear here. <Link href="/friends">Add friends</Link></small>}
    <small role="status">{notice}</small>
  </div>;
}

export type Offer = { name: string; players: string[]; next: string; closed: string | null; playing: string | null };

/** Shown to someone who opened a campaign's join link. */
export function JoinCampaign({ id, code, offer, signedIn }: { id: string; code: string; offer: Offer | null; signedIn: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const here = `/events/${id}?join=${code}`;
  async function join() {
    setBusy(true);
    setError("");
    try {
      await campaignRequest({ action: "enter", id, code });
      router.replace("/events/" + id);
      router.refresh();
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }
  if (!offer) return <section className="game-panel"><h2>This invite link no longer works</h2><p>Ask the person who sent it for a new one.</p></section>;
  return <section className="rounded-2xl border border-primary/40 bg-card p-5" aria-label="Campaign invite">
    <p className="new-eyebrow">Campaign invite</p>
    <h2 className="text-xl font-extrabold">{offer.name}</h2>
    <p className="mt-1 text-sm text-muted-foreground">With {offer.players.join(", ")}.{offer.next && ` Next is ${offer.next}.`}</p>
    <div className="pb-mission-actions">
      {offer.closed ? <strong>{offer.closed}</strong>
        : !signedIn ? <Link className="new-button primary" href={"/login?callbackUrl=" + encodeURIComponent(here)}>Sign in to join</Link>
        : <button type="button" className="new-button primary" disabled={busy} onClick={() => void join()}>{busy ? "Joining…" : "Join campaign"}</button>}
      <small role="status">{error || (offer.closed ? "" : offer.playing || "You play on a computer. You can join from here.")}</small>
    </div>
  </section>;
}
