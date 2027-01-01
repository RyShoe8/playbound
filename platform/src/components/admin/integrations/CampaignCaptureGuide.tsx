import { captureArguments, capturePlan } from "@/lib/events/campaignFilePlans";

const command = "node --import tsx scripts/check-campaign-result.ts reservation.json";
const codeStyle = "mt-1 block whitespace-pre-wrap break-words rounded bg-muted p-2 font-mono text-xs text-foreground";

export function CampaignCaptureGuide({ slug }: { slug: string }) {
  const plan = capturePlan(slug);
  if (!plan) return null;
  return (
    <details className="my-2 min-w-0 max-w-2xl rounded-lg border border-border px-3 py-2 text-sm text-foreground">
      <summary className="cursor-pointer font-semibold text-primary">Prepare a match check</summary>
      <div className="mt-3 space-y-3">
        <div>
          <strong>Before the match</strong>
          <p>{plan.setup}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Reservation edition · {plan.editions.join(" or ")}
          </p>
        </div>
        <div>
          <strong>Check the reservation</strong>
          <p>Run from the platform folder with a private reservation file. Replace example paths with your own.</p>
          <code className={codeStyle}>{command} --preflight</code>
          {plan.prepare && <>
            <p className="mt-2">Write the order once in the private recorder folder before starting the round.</p>
            <code className={codeStyle}>{command} --prepare-{plan.prepare} recorder-folder</code>
          </>}
        </div>
        <div>
          <strong>After the match</strong>
          <p>{plan.check}</p>
          {plan.window && <p>Replace START_MS and END_MS with the observed start and end times in Unix milliseconds.</p>}
          <code className={codeStyle}>{command} --capture {captureArguments(plan).join(" ")}</code>
        </div>
        <p className="text-xs text-muted-foreground">
          Keep the roster and recordings private. Offline checks never award progress or activate a campaign.
        </p>
      </div>
    </details>
  );
}
