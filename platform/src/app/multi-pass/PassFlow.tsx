"use client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { MultiPassMark } from "@/components/MultiPassBadge";
import { ArrowLeft, ArrowRight, Check, EyeOff, Gamepad2, Users, X } from "@/components/icons";
import { arrange, genreCounts } from "@/lib/dedicatedHosting/hostingPlan";
import { dollars, passFor, partyRange, savings, passQuestions, type PassGame, type PassSeats } from "@/lib/multiPass/passPlan";
import { GameArt } from "./GameArt";
import { PartyDemo, type PartyDemoHandle } from "./PartyDemo";
import { PassAccount } from "./PassAccount";
import { usePass } from "./usePass";
import "@/components/hosting/hosting-flow.css";
import "./multi-pass.css";

type Plan = { seats: Exclude<PassSeats, 0>; cents: number; available: boolean };
type Exclusive = { slug: string; title: string; coverImage?: string };
type Sort = "size" | "popular" | "name" | "genre";
const SAVE_KEY = "playbound.multipass.flow.v1";
const SORTS: [Sort, string][] = [["size", "Biggest parties"], ["popular", "Most popular"], ["name", "A to Z"], ["genre", "Genre"]];
const games = (n: number) => n + (n === 1 ? " game" : " games");

export function PassFlow({ list, plans, free, boost, popular, exclusives, onSale }: {
  list: PassGame[];
  plans: Plan[];
  /** The largest party without a pass. */
  free: number;
  boost: { enabled: boolean; seats: number };
  popular: string[];
  exclusives: Exclusive[];
  /** False while Multi Pass is hidden from the public. */
  onSale: boolean;
}) {
  const router = useRouter();
  const pass = usePass(onSale);
  const { account, pending, request } = pass;
  const [step, setStep] = useState<"games" | "pass">("games");
  const [picked, setPicked] = useState<string[]>([]);
  const [seats, setSeats] = useState<PassSeats | null>(null);
  const [message, setMessage] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const demo = useRef<PartyDemoHandle>(null);
  const loaded = useRef(false);

  const chosen = picked.flatMap((slug) => list.find((game) => game.slug === slug) ?? []);
  const [groupSize, setGroupSize] = useState(4);
  const [shared, setShared] = useState(false);
  const useful = passFor(groupSize, shared ? free : 0);
  const screen = step === "pass" && seats ? "pass" : "games";

  // Come back to the same plan after signing in, a reload or a canceled checkout.
  useEffect(() => {
    let saved: { picked?: unknown; seats?: unknown; expires?: number } = {};
    try {
      saved = JSON.parse(sessionStorage.getItem(SAVE_KEY) || "{}") ?? {};
      if (!(Number(saved.expires) > Date.now())) saved = {};
    } catch { /* Storage may be off or hold an old plan. */ }
    const query = new URLSearchParams(location.search);
    const wanted = Number(query.get("seats") || saved.seats);
    /* eslint-disable react-hooks/set-state-in-effect -- the address and saved plan are only known in the browser */
    if (Array.isArray(saved.picked)) setPicked(saved.picked.filter((slug) => list.some((game) => game.slug === slug)));
    if (plans.some((plan) => plan.seats === wanted)) setSeats(wanted as PassSeats);
    if (location.hash === "#pass") setStep("pass");
    if (query.get("checkout") === "canceled") setMessage("Checkout was canceled and nothing was charged. Your pass is still here.");
    if (query.get("checkout") === "success") setMessage("Thanks for joining. Your pass shows up here as soon as the payment is confirmed.");
    /* eslint-enable react-hooks/set-state-in-effect */
    loaded.current = true;
    const follow = () => setStep(location.hash === "#pass" ? "pass" : "games");
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, [list, plans]);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      sessionStorage.setItem(SAVE_KEY, JSON.stringify({ picked, seats, expires: Date.now() + 2 * 3600000 }));
    } catch { /* Storage may be off. */ }
  }, [picked, seats]);

  function go(to: "games" | "pass") {
    setStep(to);
    if (location.hash.slice(1) !== (to === "pass" ? "pass" : "")) history.pushState(null, "", to === "pass" ? "#pass" : location.pathname);
    requestAnimationFrame(() => {
      const frame = root.current;
      if (frame && frame.getBoundingClientRect().top < 0) frame.scrollIntoView({ block: "start" });
      frame?.querySelector<HTMLElement>("h2[tabindex]")?.focus({ preventScroll: true });
    });
  }
  function choose(next: PassSeats) {
    setSeats(next);
    if (next) go("pass");
  }
  const toggle = (slug: string) => setPicked((now) => (now.includes(slug) ? now.filter((s) => s !== slug) : [...now, slug]));

  const steps = [["games", "Plan your party"], ["pass", "Review your pass"]] as const;
  return (
    <div className="hf mp" ref={root} data-step={screen}>
      {message && <p className="hf-box mp-message" role="status">{message}</p>}
      <PassAccount {...pass} />
      <div className="hf-frame">
        <div className="hf-panel">
          <ol className="hf-progress mp-progress" aria-label="Steps">
            {steps.map(([key, label], i) => {
              const done = i === 0 && screen === "pass";
              return (
                <li key={key} data-state={key === screen ? "now" : done ? "done" : "next"}>
                  <button type="button" disabled={key === "pass" && !seats} aria-current={key === screen ? "step" : undefined} onClick={() => go(key)}>
                    <span className="hf-step-dot">{done ? <Check className="hf-mark" /> : i + 1}</span><span>{label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          {screen === "games"
            ? <Games {...{ list, plans, free, popular, chosen, picked, groupSize, setGroupSize, shared, setShared, useful, toggle, choose }} onTry={() => demo.current?.open(useful || plans[0].seats)} />
            : renderPass(plans.find((plan) => plan.seats === seats)!)}
        </div>
      </div>
      <PartyDemo ref={demo} free={free} games={[...chosen, ...list.filter((g) => g.holds > free && !picked.includes(g.slug)), ...list.filter((g) => g.holds <= free && !picked.includes(g.slug))]} />
    </div>
  );

  function renderPass(plan: Plan) {
    const people = partyRange(plan.seats, free).maximum;
    const holding = list.filter((game) => game.holds >= people);
    const short = chosen.filter((game) => game.holds < groupSize);
    const button = buying(plan);
    const buy = (
      <button type="button" className="hf-primary hf-buy" disabled={button.disabled} onClick={button.act}>
        {button.label}{!button.disabled && <ArrowRight className="hf-mark" />}
      </button>
    );
    return (
      <div className="hf-plan">
        <header className="hf-plan-head">
          <MultiPassMark size={84} />
          <div>
            <p className="hf-kicker">One pass per party</p>
            <h2 tabIndex={-1}>Multi Pass · {plan.seats} slots</h2>
            <p>You have {plan.seats} guaranteed party slots, including yours. Up to {free} available community slots can bring the total to {people}.</p>
          </div>
          <div className="hf-price"><strong>{dollars(plan.cents)}</strong><span>per month</span></div>
        </header>
        <div className="hf-stats">
          <Stat value={String(plan.seats)} label="guaranteed slots" />
          <Stat value={"+" + free} label="community slots when available" />
          <Stat value={String(people)} label="maximum party size" />
          <Stat value="1" label="pass for the party" />
        </div>
        <div className="hf-plan-body">
          <div className="hf-plan-main">
            <section className="hf-box hf-settings">
              <div className="hf-setting">
                <h3>Guaranteed slots</h3>
                <Sizes plans={plans} seats={plan.seats} pick={setSeats} />
                <p className="hf-fine">Game and room limits still apply. Only the guaranteed slots are available independently of the community pool.</p>
              </div>
              {chosen.length > 0 && (
                <div className="hf-setting">
                  <h3>Your games</h3>
                  <ul className="hf-checks">
                    {chosen.map((game) => (
                      <li key={game.slug} data-state={game.holds >= groupSize ? "yes" : "part"}>
                        <GameArt game={game} className="hf-thumb" /><span>{game.title}</span>
                        <em>{Math.min(game.holds, plan.seats)} guaranteed · up to {Math.min(game.holds, people)}</em>
                      </li>
                    ))}
                  </ul>
                  {short.length > 0 && <p className="hf-fine">Some games hold fewer than {groupSize} players. A pass cannot raise a game’s limit.</p>}
                </div>
              )}
            </section>
            <section className="hf-box hf-control mp-try">
              <div className="hf-control-copy">
                <div className="hf-box-title"><Users className="hf-icon" /><h3>Try the party system now</h3></div>
                <p>Switch community slots on and off to see how many friends can still join. This practice party doesn’t use real slots.</p>
                <button type="button" className="hf-second" onClick={() => demo.current?.open(plan.seats)}>Try a practice party<ArrowRight className="hf-mark" /></button>
              </div>
              <PartyShot people={people} />
            </section>
            <section className="hf-box">
              <div className="hf-box-head">
                <div>
                  <h3>{games(holding.length)} can hold all {people} of you</h3>
                  <p>At full community availability. Your pass guarantees {plan.seats} slots in these games.</p>
                </div>
                <button type="button" className="hf-second" onClick={() => go("games")}>See all {list.length} games</button>
              </div>
              <div className="hf-strip" aria-hidden>
                {(arrange(holding, { popular })[0]?.games ?? []).slice(0, 8).map((game: PassGame) => (
                  <span key={game.slug} data-mine={picked.includes(game.slug)}><GameArt game={game} /></span>
                ))}
              </div>
            </section>
            <div className="hf-duo">
              {exclusives.length > 0 && (
                <section className="hf-box">
                  <div className="hf-box-title"><Gamepad2 className="hf-icon" /><h3>PlayBound Exclusives</h3></div>
                  <p>Play {exclusives.length === 1 ? "our exclusive game" : "all " + exclusives.length + " of our exclusive games"} while you’re a member, plus any we add.</p>
                  <ul className="mp-exclusives">{exclusives.map((game) => <li key={game.slug}><Link href={"/games/" + game.slug}><GameArt game={{ title: game.title, cover: game.coverImage }} className="hf-thumb" />{game.title}</Link></li>)}</ul>
                </section>
              )}
              <section className="hf-box">
                <div className="hf-box-title"><EyeOff className="hf-icon" /><h3>No ads for members</h3></div>
                <p>PlayBound doesn’t run ads today. If that changes, you won’t see them while you have a pass.</p>
              </section>
              <section className="hf-box">
                <div className="hf-box-title"><MultiPassMark size={34} /><h3>A badge by your name</h3></div>
                <p>Your Multi Pass icon appears beside your name on your profile, posts and party chats.</p>
              </section>
            </div>
            <details className="hf-box hf-questions">
              <summary><h3>Questions</h3><span>Who needs one, game limits, canceling and more</span></summary>
              <div>
                {passQuestions({ free, boost, exclusives: exclusives.length }).map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
              </div>
            </details>
          </div>
          <aside className="hf-order" aria-label="Order summary">
            <p className="hf-kicker">Your order</p>
            <dl>
              <div><dt>Pass</dt><dd>Multi Pass · {plan.seats} slots</dd></div>
              <div><dt>Guaranteed</dt><dd>{plan.seats} including you</dd></div>
              <div><dt>With community slots</dt><dd>Up to {people}</dd></div>
              <div><dt>Friends need a pass</dt><dd>No</dd></div>
            </dl>
            <p className="hf-total"><span>Monthly total</span><strong>{dollars(plan.cents)}</strong></p>
            {buy}
            {button.note && <p className="hf-fine">{button.note}</p>}
            <ul className="hf-assure">{["Cancel any time", "Change size when you want", "Secure checkout with Stripe"].map((text) => <li key={text}><Check className="hf-mark" />{text}</li>)}</ul>
            <p className="hf-fine">Renews every month until you cancel. Prices are in US dollars.</p>
          </aside>
        </div>
        <button type="button" className="hf-back" onClick={() => go("games")}><ArrowLeft className="hf-mark" />Change games or pass</button>
        <div className="hf-dock"><span><strong>{dollars(plan.cents)}/month</strong><span>{plan.seats} guaranteed</span></span>{buy}</div>
      </div>
    );
  }

  /** What the button does for this person and this size. */
  function buying(plan: Plan): { label: string; disabled: boolean; note?: string; act?: () => void } {
    const off = (label: string, note?: string) => ({ label, disabled: true, note });
    if (!onSale) return off("Not on sale yet", "Multi Pass isn’t open to the public yet.");
    if (!account) return off("Checking your account…");
    const member = account.subscribed;
    const current = member && plan.seats === account.paidSeats;
    const keep = current && !!account.nextSeats;
    if (member && account.nextSeats === plan.seats) return off("Starts at your next renewal");
    if (current && !keep) return off("This is your pass");
    if (!plan.available && !keep) return off("Not open right now", "New passes of this size are paused.");
    if (!account.signedIn)
      return { label: "Sign in to check out", disabled: false, act: () => router.push("/login?callbackUrl=" + encodeURIComponent("/multi-pass?seats=" + plan.seats + "#pass")) };
    if (member && (account.status !== "active" || account.pendingUpgrade)) return off("Finish your last payment first", "Open Billing & invoices above.");
    if (account.cancelAtEnd) return off("Your pass is ending", "Resume renewal above to change its size.");
    if (!member) return { label: pending ? "Opening checkout…" : "Continue to checkout", disabled: pending, act: () => void request("checkout", plan.seats) };
    const up = plan.seats > account.paidSeats;
    const ask = keep ? "Remove your scheduled downgrade?" : "Switch to " + dollars(plan.cents) + "/month " + (up ? "now and pay the prorated difference?" : "at renewal?");
    return {
      label: keep ? "Keep this pass" : up ? "Upgrade now" : "Switch at renewal",
      disabled: pending,
      note: keep ? undefined : up ? "You pay the difference for this month today." : "Your current size stays until this month ends.",
      act: () => { if (confirm(ask)) void request("change", plan.seats); },
    };
  }
}

const Stat = ({ value, label }: { value: string; label: string }) => <div className="hf-stat"><strong>{value}</strong><span>{label}</span></div>;

function Sizes({ plans, seats, pick }: { plans: Plan[]; seats: PassSeats | null; pick: (seats: Plan["seats"]) => void }) {
  return (
    <div className="hf-choices hf-sizes" role="group" aria-label="Guaranteed slots">
      {plans.map((item) => (
        <button key={item.seats} type="button" aria-pressed={seats === item.seats} onClick={() => pick(item.seats)}>
          <strong>{item.seats} slots</strong><span>{dollars(item.cents)}/mo</span>
          {savings(item) > 0 && <small>Save {savings(item)}%</small>}
        </button>
      ))}
    </div>
  );
}

/** A still of a party, with the pass spots picked out. */
function PartyShot({ people }: { people: number }) {
  const faces = ["gamer", "fox", "robot", "yeti", "bunny", "shark", "cat", "knight", "ranger", "racer", "toaster", "ufo", "dragon", "frog", "pirate", "ghost", "owl", "mech", "penguin", "wizard", "alien", "duck", "bard", "bat"];
  return (
    <div className="hf-screen-shot mp-shot" aria-hidden>
      <div><b>Friday night party</b><i>{people} of {people}</i></div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <div>{faces.slice(0, people).map((face) => <img key={face} src={"/avatars/" + face + ".svg"} alt={`${face} profile picture`} loading="lazy" width={36} height={36} />)}</div>
    </div>
  );
}

function Games({ list, plans, free, popular, chosen, picked, groupSize, setGroupSize, shared, setShared, useful, toggle, choose, onTry }: {
  list: PassGame[]; plans: Plan[]; free: number; popular: string[]; chosen: PassGame[]; picked: string[];
  groupSize: number; setGroupSize: (n: number) => void; shared: boolean; setShared: (value: boolean) => void;
  useful: PassSeats | null; toggle: (slug: string) => void; choose: (seats: PassSeats) => void; onTry: () => void;
}) {
  const [term, setTerm] = useState("");
  const [genre, setGenre] = useState("");
  const [sort, setSort] = useState<Sort>("size");
  const [all, setAll] = useState(false);
  const ask = useRef<HTMLHeadingElement>(null);
  const genres = useMemo(() => genreCounts(list) as [string, number][], [list]);
  const most = free + plans[plans.length - 1].seats;
  const groups = useMemo(() => {
    const found = arrange(list, { term, genre, sort: sort === "size" ? "popular" : sort, popular }) as { name: string; games: PassGame[] }[];
    if (sort !== "size") return found;
    // Past the largest pass, extra room makes no difference to a party.
    const room = (game: PassGame) => Math.min(most, game.holds);
    return found.map((group) => ({ ...group, games: [...group.games].sort((a, b) => room(b) - room(a)) }));
  }, [list, term, genre, sort, popular, most]);
  const shown = new Set(groups.flatMap((group) => group.games.map((game) => game.slug))).size;
  const filtered = Boolean(term.trim() || genre || sort === "genre" || all);
  const suggested = plans.find((p) => p.seats === useful);
  const largest = plans[plans.length - 1].seats;
  const minimumShared = Math.max(0, groupSize - (useful ?? largest));
  return (
    <>
      <header className="hf-pitch">
        <h2 tabIndex={-1}>How many people are playing?</h2>
        <p className="hf-lead">Count yourself. One pass works whether you start the party or join a friend’s.</p>
      </header>
      <div className="mp-planner">
        <div className="mp-count">
          <button type="button" aria-label="One fewer player" disabled={groupSize <= 2} onClick={() => setGroupSize(groupSize - 1)}>−</button>
          <output aria-live="polite">{groupSize} players</output>
          <button type="button" aria-label="One more player" disabled={groupSize >= most} onClick={() => setGroupSize(groupSize + 1)}>+</button>
        </div>
        <div className="mp-strategy" role="group" aria-label="Community slot preference">
          <button type="button" aria-pressed={!shared} onClick={() => setShared(false)}>Guarantee everyone</button>
          <button type="button" aria-pressed={shared} onClick={() => setShared(true)}>Use community slots first</button>
        </div>
      </div>
      <div className="hf-build">
        <section className="hf-pick" aria-label="Games">
          <div className="hf-tools">
            <p className="hf-count" role="status">{shown === list.length ? list.length + " party games" : shown + " of " + games(list.length)}</p>
            <input type="search" value={term} onChange={(event) => setTerm(event.target.value)} placeholder={"Search " + list.length + " games"} aria-label="Search games" />
            <select value={sort} onChange={(event) => setSort(event.target.value as Sort)} aria-label="Sort games">
              {SORTS.map(([key, name]) => <option key={key} value={key}>Sort: {name}</option>)}
            </select>
          </div>
          <div className="hf-genres" role="group" aria-label="Filter by genre">
            {[["", list.length] as [string, number], ...genres].map(([name, count]) => (
              <button key={name} type="button" aria-pressed={genre === name} onClick={() => setGenre(name)}>{name || "All genres"}<span>{count}</span></button>
            ))}
          </div>
          <p className="hf-fine mp-legend">Optional · Pick games to check party limits. Each card shows the largest PlayBound party the game allows with community slots available.</p>
          <div className="hf-library">
            {groups.map((group) => (
              <section key={group.name}>
                {group.name && <h3>{group.name}<span>{group.games.length}</span></h3>}
                <div className="hf-grid" data-short={!filtered}>
                  {group.games.map((game) => {
                    const limit = Math.min(game.holds, most);
                    const on = picked.includes(game.slug);
                    return (
                      <article key={game.slug} className="hf-card" data-on={on}>
                        <button type="button" className="hf-card-main" aria-pressed={on} aria-label={game.title + ", up to " + limit + " players"} onClick={() => toggle(game.slug)}>
                          <GameArt game={game} />
                          <span className="hf-badge">Up to {limit}</span>
                          <span className="hf-card-tick"><Check className="hf-mark" /></span>
                          <span className="hf-card-copy"><strong>{game.title}</strong><span>{limit < groupSize ? "Too small for " + groupSize : game.genres[0]}</span></span>
                        </button>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))}
            {!groups.length && <p className="hf-empty">No games match. Try another name or genre.</p>}
            {!filtered && list.length > 12 && <button type="button" className="hf-more" onClick={() => setAll(true)}>Show all {list.length} games</button>}
          </div>
        </section>
        <aside className="hf-side" aria-label="Your Multi Pass">
          <div className="hf-level" aria-live="polite">
            <p className="hf-kicker">For {groupSize} players</p>
            <h3>{suggested ? suggested.seats + " guaranteed slots" : useful === 0 ? "Community slots only" : "Up to " + largest + " guaranteed"}</h3>
            <p>{useful === 0
              ? "You can play without a pass if all " + groupSize + " community slots are available. None are guaranteed."
              : minimumShared
                ? "You’ll need " + minimumShared + " available community " + (minimumShared === 1 ? "slot" : "slots") + " for everyone to join. " + (useful === null ? "No pass guarantees more than " + largest + "." : "")
                : "Everyone fits even when the community pool is full. With community slots, this pass can fit up to " + (free + (useful ?? largest)) + "."}</p>
          </div>
          <div className="hf-players">
            <h3 ref={ask} tabIndex={-1}>Compare guaranteed slots</h3>
            <Sizes plans={plans} seats={useful} pick={choose} />
            <p className="hf-fine">Monthly USD · Savings per slot compared with the 4-slot pass. Choose a plan to review it.</p>
            {suggested && <button type="button" className="hf-primary" onClick={() => choose(suggested.seats)}>Review {suggested.seats} slots · {dollars(suggested.cents)}/mo<ArrowRight className="hf-mark" /></button>}
            {useful === 0 && <Link className="hf-second" href="/friends">Try community slots</Link>}
          </div>
          {chosen.length > 0 && (
            <ul className="hf-chosen" aria-label="Games you picked">
              {chosen.map((game) => (
                <li key={game.slug}><GameArt game={game} className="hf-thumb" /><span>{game.title}</span><small>{game.holds < groupSize ? "Limit " + game.holds : "Fits " + groupSize}</small><button type="button" aria-label={"Remove " + game.title} onClick={() => toggle(game.slug)}><X className="hf-mark" /></button></li>
              ))}
            </ul>
          )}
          <button type="button" className="hf-second" onClick={onTry}>Try a practice party</button>
        </aside>
      </div>
      <div className="hf-dock">
        <span><strong>{groupSize} players</strong><span>{suggested ? suggested.seats + " guaranteed" : useful === 0 ? "Subject to availability" : largest + " guaranteed max"}</span></span>
        <button type="button" className="hf-primary" onClick={() => { ask.current?.scrollIntoView({ block: "center" }); ask.current?.focus({ preventScroll: true }); }}>Compare passes<ArrowRight className="hf-mark" /></button>
      </div>
    </>
  );
}
