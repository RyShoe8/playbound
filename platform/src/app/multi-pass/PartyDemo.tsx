"use client";
import { useEffect, useImperativeHandle, useReducer, useRef, useState, type Ref } from "react";
import { MultiPassMark } from "@/components/MultiPassBadge";
import { PartyActionIconView } from "@/components/friends/partyActionStyle";
import { Check, Crown, Send, UserPlus, X } from "@/components/icons";
import { YOU, demoActions, demoLimit, demoReducer, demoSpots, startDemo } from "@/lib/multiPass/partyDemo";
import { dollars, type PassGame, type PassSeats } from "@/lib/multiPass/passPlan";
import { plans } from "@/lib/multiPass/plans";
import { GameArt } from "./GameArt";

export type PartyDemoHandle = { open: (seats: PassSeats) => void };
const TASKS = [["grow", "Use extra slots"], ["game", "Pick a game"], ["start", "Ready up and start"], ["chat", "Say hi in chat"]] as const;

/** A practice party over the page. Friends are simulated. */
export function PartyDemo({ ref, free, games }: { ref: Ref<PartyDemoHandle>; free: number; games: PassGame[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [run, setRun] = useState<{ id: number; seats: PassSeats } | null>(null);
  useImperativeHandle(ref, () => ({
    open(seats) {
      setRun((last) => ({ id: (last?.id ?? 0) + 1, seats: seats || plans[0].seats }));
      dialog.current?.showModal();
    },
  }), []);
  return (
    <dialog
      ref={dialog}
      className="hf-dialog mp-demo"
      aria-label="Practice party"
      onClose={() => setRun(null)}
      onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
    >
      <header>
        <div>
          <h2>Practice party</h2>
          <p>Try anything. These friends are simulated and nothing here is saved.</p>
        </div>
        <button type="button" className="hf-close" aria-label="Close" onClick={() => dialog.current?.close()}><X className="hf-mark" /></button>
      </header>
      {run && <Room key={run.id} free={free} seats={run.seats} games={games} />}
    </dialog>
  );
}

function Room({ free, seats, games }: { free: number; seats: PassSeats; games: PassGame[] }) {
  const [party, send] = useReducer(demoReducer, null, () => startDemo(free, seats));
  const [draft, setDraft] = useState("");
  const log = useRef<HTMLUListElement>(null);
  const { members, invited, status, chat } = party;
  const actions = demoActions(party);
  const limit = demoLimit(party);
  const spots = demoSpots(party);
  const people = members.length + invited.length;
  const waiting = status === "forming" && party.game !== null && members.some((m) => m.name !== YOU && !m.ready);
  const asked = chat.at(-1)?.from === YOU;

  // Friends join, get ready and answer a moment after you act.
  useEffect(() => {
    if (!invited.length) return;
    const timer = setTimeout(() => send({ type: "arrive" }), 420);
    return () => clearTimeout(timer);
  }, [invited.length]);
  const readyCount = members.filter((m) => m.ready).length;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => send({ type: "friendReady" }), 380);
    return () => clearTimeout(timer);
  }, [waiting, readyCount, members.length]);
  useEffect(() => {
    if (status !== "launching") return;
    const timer = setTimeout(() => send({ type: "live" }), 2200);
    return () => clearTimeout(timer);
  }, [status]);
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
    if (!asked) return;
    const timer = setTimeout(() => send({ type: "reply" }), 1100);
    return () => clearTimeout(timer);
  }, [asked, chat.length]);

  const fits = games.filter((game) => game.holds >= people);
  const full = spots === 0;
  const cost = plans.find((plan) => plan.seats === seats);
  const why = invited.length
    ? invited.length + (invited.length === 1 ? " friend" : " friends") + " on the way"
    : !full
      ? spots + (spots === 1 ? " spot left" : " spots left")
      : party.game && limit === party.game.holds
        ? party.game.title + " holds " + limit + " people"
        : party.pass
          ? "Your party is full"
          : "No more community slots. Turn the pass on to invite more people.";
  return (
    <div className="hf-dialog-body mp-room">
      <ol className="mp-tasks" aria-label="Things to try">
        {TASKS.map(([key, label]) => (
          <li key={key} data-done={party.tried[key]}><span><Check className="hf-mark" /></span>{label}</li>
        ))}
      </ol>

      <div className="mp-stage" data-status={status}>
        {party.game && <GameArt game={party.game} className="hf-art mp-backdrop" />}
        <div className="mp-stage-copy">
          <p className="hf-kicker">{status === "playing" ? "Playing now" : status === "launching" ? "Starting" : "Friday night party"}</p>
          <h3 aria-live="polite">{party.game ? party.game.title : "What are we playing?"}</h3>
          <p>
            {status === "playing"
              ? "In a real party, your game opens now and everyone goes to the same place."
              : status === "launching"
                ? "Getting everyone into the same game…"
                : party.game
                  ? readyCount + " of " + members.length + " ready"
                  : "Pick a game below. We only show ones that hold everyone here."}
          </p>
        </div>
        <div className="mp-stage-actions">
          {actions.ready.visible && (
            <button type="button" className="hf-second" disabled={!actions.ready.enabled} title={actions.ready.title || undefined} onClick={() => send({ type: "ready" })}>
              <PartyActionIconView icon={actions.ready.icon} />{actions.ready.label}
            </button>
          )}
          {status === "forming" && (
            <button type="button" className="hf-primary" disabled={!actions.join.visible || !actions.join.enabled} title={actions.join.title || undefined} onClick={() => send({ type: "start" })}>
              <PartyActionIconView icon="play" />{actions.join.label}
            </button>
          )}
          {status === "launching" && <span className="mp-live" role="status"><PartyActionIconView icon="loader" />Starting…</span>}
          {status === "playing" && <button type="button" className="hf-primary" onClick={() => send({ type: "again" })}>Pick another game</button>}
        </div>
      </div>

      <div className="mp-columns">
        <section className="hf-box" aria-label="Party members">
          <div className="hf-box-head">
            <div>
              <h3>{members.length} in party · {spots} open</h3>
              <p role="status">{why}</p>
            </div>
            <button type="button" className="mp-switch" role="switch" aria-checked={party.pass} onClick={() => send({ type: "pass", on: !party.pass })}>
              <MultiPassMark size={26} /><span>{seats}-slot pass</span><i aria-hidden />
            </button>
          </div>
          <button type="button" className="hf-second" aria-pressed={party.community} onClick={() => send({ type: "community", on: !party.community })}>
            Community slots · {party.community ? free + " available" : "Pool full"}
          </button>
          <p className="hf-fine">{party.pass ? Math.min(seats, limit) : 0} guaranteed · {Math.max(0, limit - (party.pass ? seats : 0))} community. Existing players stay if availability drops.</p>
          <div className="hf-quick">
            <button type="button" className="hf-second" disabled={full} onClick={() => send({ type: "invite", count: 1 })}><UserPlus className="size-5" />Invite a friend</button>
            <button type="button" className="hf-second" disabled={full} onClick={() => send({ type: "invite", count: spots })}>Fill the party</button>
          </div>
          <ul className="mp-people">
            {members.map((m, i) => (
              <li key={m.name} data-ready={m.ready} data-extra={party.pass && i < seats}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.image} alt={`Profile picture of ${m.name}`} width={38} height={38} />
                <span>
                  <strong>{m.name}{m.name === YOU && <><Crown className="size-4" />{party.pass && <MultiPassMark size={17} />}</>}</strong>
                  <small>{status === "playing" ? "Playing" : m.ready ? actions.memberReadyLabel : actions.memberNotReadyLabel}</small>
                </span>
                {m.name !== YOU && status !== "launching" && <button type="button" aria-label={"Remove " + m.name} title="Remove" onClick={() => send({ type: "remove", name: m.name })}><X className="hf-mark" /></button>}
              </li>
            ))}
            {Array.from({ length: Math.max(0, limit - members.length) }, (_, i) => (
              <li key={"open" + i} className="mp-open" data-extra={party.pass && members.length + i < seats}>{i < invited.length ? "Joining…" : party.pass && members.length + i < seats ? "Guaranteed" : "Community"}</li>
            ))}
          </ul>
          {!party.pass && cost && <p className="hf-fine">The pass you’re looking at guarantees {seats} slots for {dollars(cost.cents)} a month.</p>}
        </section>

        <div className="mp-side">
          <section className="hf-box" aria-label="Pick a game">
            <h3>Pick a game</h3>
            {fits.length ? (
              <div className="mp-shelf">
                {fits.slice(0, 12).map((game) => (
                  <button key={game.slug} type="button" aria-pressed={party.game?.slug === game.slug} disabled={status === "launching"} onClick={() => send({ type: "pick", game })}>
                    <GameArt game={game} className="hf-thumb" />
                    <span><strong>{game.title}</strong><small>Up to {game.holds}</small></span>
                  </button>
                ))}
              </div>
            ) : <p>No game on the list holds {people} people. Remove someone to see more.</p>}
          </section>
          <section className="hf-box mp-chat" aria-label="Party chat">
            <h3>Party chat</h3>
            <ul ref={log} aria-live="polite">{chat.map((m) => <li key={m.id} data-you={m.from === YOU}><strong>{m.from}</strong>{m.text}</li>)}</ul>
            <form onSubmit={(event) => { event.preventDefault(); send({ type: "say", text: draft }); setDraft(""); }}>
              <input value={draft} maxLength={200} onChange={(event) => setDraft(event.target.value)} placeholder="Message your party" aria-label="Message your party" />
              <button className="hf-second" aria-label="Send" disabled={!draft.trim()}><Send className="size-5" /></button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
