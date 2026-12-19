"use client";

import { useMemo, useState } from "react";

/**
 * "Plan your night": the hosting page's interactive explanation of slots.
 *
 * A visitor picks a plan size, gives some slots to an always-on server and
 * some to a party, and watches the bar split. Party Boost lights up extra
 * slots on the party, and ending the party hands its slots back. Ten seconds
 * of this replaces paragraphs about pools and allocation.
 *
 * Purely illustrative: nothing here talks to the server.
 */

type Package = { slots: number; priceCents: number };

const STEP = 4;

export function SlotPlanner({
  packages,
  boostSeats,
  boostEnabled,
  freePartySize,
  serverGame = "Dedicated",
  partyGame = "Private",
}: {
  packages: Package[];
  boostSeats: number;
  boostEnabled: boolean;
  freePartySize: number;
  serverGame?: string;
  partyGame?: string;
}) {
  const sizes = useMemo(() => {
    const list = packages.map((p) => p.slots).filter((n) => n > 0).sort((a, b) => a - b);
    return list.length ? list : [4, 8, 12, 16];
  }, [packages]);
  const [plan, setPlan] = useState(() => (sizes.includes(8) ? 8 : sizes[Math.min(1, sizes.length - 1)]));
  const [server, setServer] = useState(4);
  const [party, setParty] = useState(4);
  const [boost, setBoost] = useState(boostEnabled);
  const [ended, setEnded] = useState(false);

  // Keep the split inside the plan when the plan shrinks.
  const serverSlots = Math.min(server, plan);
  const partySlots = ended ? 0 : Math.min(party, plan - serverSlots);
  const freeSlots = plan - serverSlots - partySlots;
  const boostOn = boostEnabled && boost && !ended;
  const price = packages.find((p) => p.slots === plan)?.priceCents;

  const changeServer = (delta: number) => setServer(Math.max(0, Math.min(plan - partySlots, serverSlots + delta)));
  const changeParty = (delta: number) => {
    setEnded(false);
    setParty(Math.max(0, Math.min(plan - serverSlots, partySlots + delta)));
  };

  const cells: Array<"server" | "party" | "free" | "boost"> = [
    ...Array<"server">(serverSlots).fill("server"),
    ...Array<"party">(partySlots).fill("party"),
    ...Array<"boost">(boostOn ? boostSeats : 0).fill("boost"),
    ...Array<"free">(freeSlots).fill("free"),
  ];

  const summary = [
    serverSlots ? `a ${serverSlots}-player ${serverGame} server running all week` : null,
    partySlots ? `a ${partySlots}-player ${partyGame} party tonight${boostOn ? ` (${partySlots + boostSeats} players with Party Boost)` : ""}` : !ended ? "a free party for up to " + (freePartySize + (boostOn ? boostSeats : 0)) + " players using community capacity" : null,
    freeSlots ? `${freeSlots} slots ready for whatever comes next` : null,
  ].filter(Boolean);

  return (
    <div className="rounded-3xl border border-border bg-card p-5 sm:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-widest text-primary">Plan your night</p>
          <h2 className="mt-1 text-2xl font-bold sm:text-3xl">See exactly where your slots go</h2>
        </div>
        <div role="radiogroup" aria-label="Plan size" className="flex flex-wrap gap-2">
          {sizes.map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={plan === n}
              onClick={() => setPlan(n)}
              className={`rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors ${plan === n ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/50"}`}
            >
              {n} slots
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_18rem]">
        <div>
          <div
            className="grid gap-1.5"
            style={{ gridTemplateColumns: `repeat(${Math.min(cells.length, 16)}, minmax(0, 1fr))` }}
            role="img"
            aria-label={`${plan} slots: ${serverSlots} for an always-on server, ${partySlots} for a party, ${freeSlots} free${boostOn ? `, plus ${boostSeats} Party Boost slots` : ""}`}
          >
            {cells.map((kind, i) => (
              <span
                key={`${kind}-${i}`}
                className={`h-9 rounded-md transition-all duration-300 motion-reduce:transition-none ${
                  kind === "server"
                    ? "bg-primary"
                    : kind === "party"
                      ? "bg-violet-500"
                      : kind === "boost"
                        ? "border-2 border-dashed border-amber-400 bg-amber-400/15"
                        : "bg-secondary"
                }`}
              />
            ))}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
            <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-primary" /> Always-on server</li>
            <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-violet-500" /> Party</li>
            {boostEnabled ? <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm border border-dashed border-amber-400" /> Party Boost, included</li> : null}
            <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-secondary" /> Free</li>
          </ul>
          <p className="mt-5 text-base sm:text-lg" aria-live="polite">
            <strong>{plan} slots{price != null ? ` · $${(price / 100).toFixed(2)}/month` : ""}:</strong>{" "}
            {summary.length ? `${summary.join(", ")}.` : "nothing running yet. Add a server or a party."}
          </p>
        </div>

        <div className="space-y-3">
          <Stepper label="Always-on server" hint={serverGame} value={serverSlots} onMinus={() => changeServer(-STEP)} onPlus={() => changeServer(STEP)} canPlus={serverSlots + partySlots < plan} />
          <Stepper label="Party" hint={ended ? "Ended. Its slots are back." : partySlots ? partyGame : "Community capacity · no rental slots"} value={partySlots} onMinus={() => changeParty(-STEP)} onPlus={() => changeParty(STEP)} canPlus={serverSlots + partySlots < plan} />
          {boostEnabled ? (
            <label className="flex items-center justify-between gap-3 rounded-xl border border-border p-3 text-sm">
              <span>
                <span className="font-semibold">⚡ Party Boost</span>
                <span className="block text-xs text-muted-foreground">+{boostSeats} party slots, subject to capacity and game limits</span>
              </span>
              <input type="checkbox" className="size-4" checked={boost} onChange={(e) => setBoost(e.target.checked)} />
            </label>
          ) : null}
          <button
            type="button"
            onClick={() => setEnded(!ended)}
            className="w-full rounded-xl border border-border px-3 py-2 text-sm font-semibold hover:bg-secondary disabled:opacity-50"
          >
            {ended ? "Start party again" : "End the party"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Stepper({ label, hint, value, onMinus, onPlus, canPlus }: {
  label: string;
  hint: string;
  value: number;
  onMinus: () => void;
  onPlus: () => void;
  canPlus: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-border p-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold">{label}</p>
        <p className="truncate text-xs text-muted-foreground">{hint}</p>
      </div>
      <div className="flex items-center gap-2">
        <button type="button" aria-label={`Fewer slots for ${label}`} onClick={onMinus} disabled={value === 0} className="size-8 rounded-full border border-border font-bold hover:bg-secondary disabled:opacity-40">−</button>
        <span className="w-8 text-center font-bold tabular-nums">{value}</span>
        <button type="button" aria-label={`More slots for ${label}`} onClick={onPlus} disabled={!canPlus} className="size-8 rounded-full border border-border font-bold hover:bg-secondary disabled:opacity-40">+</button>
      </div>
    </div>
  );
}
