"use client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { MultiPassMark } from "@/components/MultiPassBadge";
import { ArrowLeft, ArrowRight, Check, EyeOff, Gamepad2, Users, X } from "@/components/icons";
import { arrange, genreCounts } from "@/lib/dedicatedHosting/hostingPlan";
import { dollars, passFor, passForGames, passLabel, passQuestions, type PassGame, type PassSeats } from "@/lib/multiPass/passPlan";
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
const names = (list: string[]) => new Intl.ListFormat("en", { type: "conjunction" }).format(list);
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
  const useful = passForGames(chosen, free);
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

  const steps = [["games", "Games and people"], ["pass", "Your pass"]] as const;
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
            ? <Games {...{ list, plans, free, popular, chosen, picked, seats, useful, toggle, choose }} onTry={() => demo.current?.open(seats || useful)} />
            : renderPass(plans.find((plan) => plan.seats === seats)!)}
        </div>
      </div>
      <PartyDemo ref={demo} free={free} games={[...chosen, ...list.filter((g) => g.holds > free && !picked.includes(g.slug)), ...list.filter((g) => g.holds <= free && !picked.includes(g.slug))]} />
    </div>
  );

  function renderPass(plan: Plan) {
    const people = free + plan.seats;
    const holding = list.filter((game) => game.holds >= people);
    const bigger = list.filter((game) => game.holds > free);
    const short = chosen.filter((game) => game.holds < people);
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
            <p className="hf-kicker">One pass, room for everyone</p>
            <h2 tabIndex={-1}>Multi Pass +{plan.seats}</h2>
            <p>Your parties can hold {people} people. Only you need the pass.</p>
          </div>
          <div className="hf-price"><strong>{dollars(plan.cents)}</strong><span>per month</span></div>
        </header>
        <div className="hf-stats">
          <Stat value={String(people)} label="people in your party" />
          <Stat value={"+" + plan.seats} label={"on top of the free " + free} />
          <Stat value={String(bigger.length)} label="games play bigger with it" />
          <Stat value="1" label="pass for the whole party" />
        </div>
        <div className="hf-plan-body">
          <div className="hf-plan-main">
            <section className="hf-box hf-settings">
              <div className="hf-setting">
                <h3>Party size</h3>
                <Sizes {...{ plans, free, seats: plan.seats, useful }} pick={(next) => next && setSeats(next)} paidOnly />
              </div>
              {chosen.length > 0 && (
                <div className="hf-setting">
                  <h3>Your games</h3>
                  <ul className="hf-checks">
                    {chosen.map((game) => (
                      <li key={game.slug} data-state={game.holds >= people ? "yes" : "part"}>
                        <GameArt game={game} className="hf-thumb" /><span>{game.title}</span>
                        <em>{game.holds >= people ? <><Check className="hf-mark" />Holds all {people}</> : "Holds up to " + game.holds}</em>
                      </li>
                    ))}
                  </ul>
                  {useful !== plan.seats && useful > 0 && <p className="hf-fine">Pass +{useful} is the best fit for these games.</p>}
                  {useful === 0 && <p className="hf-fine">These games fit in a free party, so you don’t need a pass for them.</p>}
                  {short.length > 0 && useful === plan.seats && <p className="hf-fine">The game sets its own limit, and a pass can’t change that.</p>}
                </div>
              )}
            </section>
            <section className="hf-box hf-control mp-try">
              <div className="hf-control-copy">
                <div className="hf-box-title"><Users className="hf-icon" /><h3>Try the party system now</h3></div>
                <p>Invite friends, watch the party grow past {free}, pick a game and start it together. It’s a practice party, so nothing you do there is real.</p>
                <button type="button" className="hf-second" onClick={() => demo.current?.open(plan.seats)}>Try a practice party<ArrowRight className="hf-mark" /></button>
              </div>
              <PartyShot people={people} />
            </section>
            <section className="hf-box">
              <div className="hf-box-head">
                <div>
                  <h3>{games(holding.length)} can hold all {people} of you</h3>
                  <p>{bigger.length} of our {list.length} party games go past {free} people.</p>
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
                <p>Your pass shows next to your username in parties, chats and on your profile.</p>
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
              <div><dt>Pass</dt><dd>Multi Pass +{plan.seats}</dd></div>
              <div><dt>Party size</dt><dd>Up to {people} people</dd></div>
              <div><dt>Friends need a pass</dt><dd>No</dd></div>
            </dl>
            <p className="hf-total"><span>Monthly total</span><strong>{dollars(plan.cents)}</strong></p>
            {buy}
            {button.note && <p className="hf-fine">{button.note}</p>}
            <ul className="hf-assure">{["Cancel any time", "Change size when you want", "Secure checkout with Stripe"].map((text) => <li key={text}><Check className="hf-mark" />{text}</li>)}</ul>
            <p className="hf-fine">Renews every month until you cancel. Prices are in US dollars.</p>
          </aside>
        </div>
        <button type="button" className="hf-back" onClick={() => go("games")}><ArrowLeft className="hf-mark" />Change games or party size</button>
        <div className="hf-dock"><span><strong>{dollars(plan.cents)}/month</strong><span>Up to {people} people</span></span>{buy}</div>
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

function Sizes({ plans, free, seats, useful, pick, paidOnly = false }: { plans: Plan[]; free: number; seats: PassSeats | null; useful: PassSeats; pick: (seats: PassSeats) => void; paidOnly?: boolean }) {
  const items: { seats: PassSeats; cents: number }[] = [...(paidOnly ? [] : [{ seats: 0 as const, cents: 0 }]), ...plans];
  return (
    <div className="hf-choices hf-sizes" role="group" aria-label="Party size">
      {items.map((item) => (
        <button key={item.seats} type="button" aria-pressed={seats === item.seats} data-fit={useful > 0 && useful === item.seats} onClick={() => pick(item.seats)}>
          <strong>{free + item.seats}</strong><span>{item.seats ? dollars(item.cents) + "/mo" : "Free"}</span>
        </button>
      ))}
    </div>
  );
}

/** A still of a party, with the pass spots picked out. */
function PartyShot({ people }: { people: number }) {
  const faces = ["gamer", "fox", "robot", "yeti", "bunny", "shark", "cat", "knight", "ranger", "racer", "toaster", "ufo", "dragon", "frog", "pirate", "ghost", "owl", "mech", "penguin", "wizard"];
  return (
    <div className="hf-screen-shot mp-shot" aria-hidden>
      <div><b>Friday night party</b><i>{people} of {people}</i></div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <div>{faces.slice(0, people).map((face) => <img key={face} src={"/avatars/" + face + ".svg"} alt={`${face} profile picture`} loading="lazy" width={36} height={36} />)}</div>
    </div>
  );
}

function Games({ list, plans, free, popular, chosen, picked, seats, useful, toggle, choose, onTry }: {
  list: PassGame[]; plans: Plan[]; free: number; popular: string[]; chosen: PassGame[]; picked: string[];
  seats: PassSeats | null; useful: PassSeats; toggle: (slug: string) => void; choose: (seats: PassSeats) => void; onTry: () => void;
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
    const room = (game: PassGame) => Math.max(free, Math.min(most, game.holds));
    return found.map((group) => ({ ...group, games: [...group.games].sort((a, b) => room(b) - room(a)) }));
  }, [list, term, genre, sort, popular, free, most]);
  const shown = new Set(groups.flatMap((group) => group.games.map((game) => game.slug))).size;
  const filtered = Boolean(term.trim() || genre || sort === "genre" || all);
  const bigger = list.filter((game) => game.holds > free).length;
  const why = useful ? chosen.filter((game) => passFor(game.holds, free) === useful).map((game) => game.title) : [];
  return (
    <>
      <header className="hf-pitch">
        <h2 tabIndex={-1}>What do you want to play together?</h2>
        <p className="hf-lead">Parties of {free} are free. One Multi Pass makes room for up to {most}, and your friends don’t need their own.</p>
        <ul className="hf-points">
          {["Only one person needs the pass", "Works in any party you join", bigger + " games play bigger"].map((text) => <li key={text}><Check className="hf-mark" />{text}</li>)}
        </ul>
      </header>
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
          <p className="hf-fine mp-legend">The badge shows the smallest pass that fills that game’s party.</p>
          <div className="hf-library">
            {groups.map((group) => (
              <section key={group.name}>
                {group.name && <h3>{group.name}<span>{group.games.length}</span></h3>}
                <div className="hf-grid" data-short={!filtered}>
                  {group.games.map((game) => {
                    const need = passFor(game.holds, free);
                    const on = picked.includes(game.slug);
                    return (
                      <article key={game.slug} className="hf-card" data-on={on}>
                        <button type="button" className="hf-card-main" aria-pressed={on} aria-label={game.title + ", up to " + game.holds + " people, " + passLabel(need)} onClick={() => toggle(game.slug)}>
                          <GameArt game={game} />
                          <span className="hf-badge" data-pass={need}>{passLabel(need)}</span>
                          <span className="hf-card-tick"><Check className="hf-mark" /></span>
                          <span className="hf-card-copy"><strong>{game.title}</strong><span>{["Up to " + game.holds, game.genres[0]].filter(Boolean).join(" · ")}</span></span>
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
          <p className="hf-kicker">Your party</p>
          <div className="hf-level" aria-live="polite">
            <h3>{!chosen.length ? "How big can it get?" : useful ? "Multi Pass +" + useful : "Free party"}</h3>
            <div className="hf-ladder mp-ladder" aria-hidden>
              {[0 as const, ...plans.map((plan) => plan.seats)].map((n) => <span key={n} data-pass={n} data-on={chosen.length > 0 && n <= useful}>{free + n}</span>)}
            </div>
            <p>
              {!chosen.length
                ? "Pick games to see how many people they hold, or go straight to your party size."
                : useful
                  ? names(why.length > 2 ? [...why.slice(0, 2), why.length - 2 + " more"] : why) + (why.length === 1 ? " can" : " can all") + " fill a party of " + (free + useful) + (Math.max(...chosen.map((g) => g.holds)) < free + useful ? " or close to it." : ".")
                  : (chosen.length === 1 ? "This game fits" : "These games all fit") + " in a free party. You don’t need a pass."}
            </p>
          </div>
          {chosen.length > 0 && (
            <ul className="hf-chosen" aria-label="Games you picked">
              {chosen.map((game) => (
                <li key={game.slug}><GameArt game={game} className="hf-thumb" /><span>{game.title}</span><small>Up to {game.holds}</small><button type="button" aria-label={"Remove " + game.title} onClick={() => toggle(game.slug)}><X className="hf-mark" /></button></li>
              ))}
            </ul>
          )}
          <div className="hf-players">
            <h3 ref={ask} tabIndex={-1}>How many people do you want in your party?</h3>
            <Sizes {...{ plans, free, seats, useful }} pick={choose} />
            {seats === 0
              ? <p role="status">You’re all set. Parties of {free} are free. <Link className="underline" href="/friends">Start a party</Link></p>
              : <p className="hf-fine">{useful ? "The marked size fits your games best." : "Counting you. Each game keeps its own limit."}</p>}
          </div>
          <button type="button" className="hf-second" onClick={onTry}>Try a practice party</button>
        </aside>
      </div>
      <div className="hf-dock">
        <span><strong>{chosen.length ? (useful ? "Multi Pass +" + useful : "Free party") : "Pick your games"}</strong><span>{chosen.length ? games(chosen.length) : "Or skip to party size"}</span></span>
        <button type="button" className="hf-primary" onClick={() => { ask.current?.scrollIntoView({ block: "center" }); ask.current?.focus({ preventScroll: true }); }}>Next: people<ArrowRight className="hf-mark" /></button>
      </div>
    </>
  );
}
