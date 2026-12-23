import { notFound } from "next/navigation";
import { multiPassPublic } from "@/lib/multiPass/visibility";
import { MultiPassMark } from "@/components/MultiPassBadge";
import { plans } from "@/lib/multiPass/plans";
import { getPlatformLimits } from "@/lib/entitlements/pool";
import { config } from "@/lib/multiPass/store";
import { PassAccount } from "./PassAccount";
import { Gamepad2, Users, EyeOff } from "@/components/icons";
import { connection } from "next/server";
import { Suspense } from "react";
export const metadata = multiPassPublic ? {
  title: "Multi Pass | PlayBound",
  description:
    "Bring up to 12 more friends, play every PlayBound Exclusive and browse ad-free. From $5 a month.",
} : { robots: { index: false } };

export default function MultiPass() {
  if (!multiPassPublic && process.env.PLAYBOUND_LOCAL_PREVIEW !== "1") notFound();
  return <Suspense fallback={<p>Loading Multi Pass…</p>}><MultiPassContent /></Suspense>;
}

async function MultiPassContent() {
  await connection();
  const [limits, settings] = await Promise.all([getPlatformLimits(), config()]);
  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-8">
      <header className="relative isolate overflow-hidden rounded-3xl bg-[#101727] p-7 text-white sm:p-12">
        <div
          aria-hidden
          className="absolute inset-0 -z-10"
          style={{
            background:
              "radial-gradient(circle at 85% 60%,#0b757d88,transparent 34%),repeating-linear-gradient(120deg,transparent,transparent 24px,#ffffff06 24px,#ffffff06 25px)",
          }}
        />
        <div className="absolute right-[7%] top-1/2 hidden -translate-y-1/2 drop-shadow-2xl md:block">
          <MultiPassMark size={196} />
        </div>
        <div className="flex items-center gap-3 font-mono text-xs font-bold uppercase tracking-[.22em] text-[#5cf6e1]">
          <MultiPassMark size={34} /> PlayBound membership
        </div>
        <h1 className="my-5 text-5xl font-black tracking-tight sm:text-7xl">
          Multi Pass
        </h1>
        <p className="max-w-sm text-lg text-slate-200">
          Make room for the whole crew. Pick how many extra seats you need and
          get every perk.
        </p>
      </header>
      <div className="grid gap-5 sm:grid-cols-3">
        {(
          [
            [
              Users,
              "Bigger parties",
              "Bring your extra seats to a friend’s party or host your own.",
            ],
            [
              EyeOff,
              "Ad-free browsing",
              "Enjoy the entire PlayBound site without ads.",
            ],
            [
              Gamepad2,
              "PlayBound Exclusives",
              "Play every included game, including new releases, while you’re a member.",
            ],
          ] as const
        ).map(([Icon, title, copy]) => (
          <div key={String(title)} className="space-y-1">
            <Icon className="mb-2 text-primary" size={22} />
            <h2 className="font-bold">{String(title)}</h2>
            <p className="text-sm text-muted-foreground">{String(copy)}</p>
          </div>
        ))}
      </div>
      {!multiPassPublic ? (
        <section className="space-y-4" aria-label="Sample memberships">
          <h2 className="text-xl font-bold">Choose how many more friends to bring</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {plans.map(plan=><article key={plan.seats} className="space-y-2 rounded-2xl border border-border bg-card p-5">
              <h3 className="text-xl font-bold text-primary">+{plan.seats} party slots</h3>
              <p className="text-sm">Up to {limits.maxFreePartySize + plan.seats} players including the host</p>
              <p className="font-semibold">${plan.cents / 100} per month</p>
            </article>)}
          </div>
          <p className="text-sm text-muted-foreground">Local preview only. Subscriptions are unavailable here.</p>
        </section>
      ) : <PassAccount
        base={limits.maxFreePartySize}
        plans={plans.map((plan, i) => ({
          ...plan,
          available: settings.plans[i].available,
        }))}
      />}
      <section className="space-y-2 border-t border-border py-6 text-sm text-muted-foreground">
        <h2 className="font-bold text-foreground">How your pass works</h2>
        <p>
          Use your pass in one party at a time. The largest available slot bonus
          applies. Game limits and hosting capacity still apply. Dedicated
          hosting is sold separately.
        </p>
        <p>
          Your pass icon appears beside your username. Monthly prices are in
          USD. Your plan renews automatically until canceled. Upgrades are
          prorated today. Downgrades and cancellations take effect at the end of
          your billing period.
        </p>
        <p>
          When membership ends you keep your saves, progress and separately
          purchased games.
        </p>
      </section>
    </main>
  );
}
