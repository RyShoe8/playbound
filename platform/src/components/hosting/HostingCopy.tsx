import Link from "next/link";
import type { GameHostingCopy, PlanCopy } from "@/lib/dedicatedHosting/hostingCopy";

/** The three cards written for one page. */
export function CopyPoints({ heading, points }: { heading: string; points: GameHostingCopy["points"] }) {
  return (
    <section className="space-y-4">
      <h2 className="text-2xl font-bold">{heading}</h2>
      <div className="grid gap-4 md:grid-cols-3">
        {points.map(({ title, text }) => (
          <article key={title} className="rounded-2xl border border-border bg-card p-5">
            <h3 className="font-bold">{title}</h3>
            <p className="mt-2 text-sm text-muted-foreground">{text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

export function CopyQuestions({ heading, questions, read }: {
  heading: string;
  questions: PlanCopy["questions"];
  read?: GameHostingCopy["read"];
}) {
  return (
    <section className="rounded-2xl border border-border bg-card p-6 sm:p-8">
      <h2 className="text-2xl font-bold">{heading}</h2>
      <dl className="mt-5 grid gap-x-8 gap-y-6 md:grid-cols-2">
        {questions.map(({ q, a }) => (
          <div key={q}>
            <dt className="font-semibold">{q}</dt>
            <dd className="mt-1 text-sm text-muted-foreground">{a}</dd>
          </div>
        ))}
      </dl>
      {read ? <Link href={read.href} className="mt-6 inline-flex text-sm font-semibold text-primary hover:underline">{read.label} →</Link> : null}
    </section>
  );
}
