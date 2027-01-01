import type { CampaignReview } from "@/lib/events/campaignReview";

export function CampaignResearch({ alternative }: { alternative: NonNullable<CampaignReview["alternative"]> }) {
  return (
    <span className="my-2 block border-l-2 border-border pl-3 text-sm">
      <strong className="block">Still to investigate · {alternative.data}</strong>
      <span className="block">{alternative.next}</span>
      {alternative.counterexample && (
        <span className="mt-1 block"><strong>Check for false credit</strong> · {alternative.counterexample}</span>
      )}
      <span className="text-xs text-muted-foreground">{alternative.level}
        {alternative.reference && <> · <a className="underline" href={alternative.reference} target="_blank" rel="noreferrer">Research source</a></>}
      </span>
    </span>
  );
}
