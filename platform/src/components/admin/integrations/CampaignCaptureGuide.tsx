import { captureArguments, capturePlan } from "@/lib/events/campaignFilePlans";
import type { HostProbe } from "@/lib/events/campaignHostProbe";
import { lookupPlans } from "@/lib/events/campaignLookupPlans";
import { observationPlans } from "@/lib/events/campaignObservations";
import { reservationDraft } from "@/lib/events/campaignReservation";

const command = "node --import tsx scripts/check-campaign-result.ts reservation.json";
const codeStyle = "mt-1 block whitespace-pre-wrap break-words rounded bg-muted p-2 font-mono text-xs text-foreground";

export function CampaignCaptureGuide({ slug, host }: { slug: string; host?: HostProbe }) {
  const plan = capturePlan(slug);
  const lookup = lookupPlans.get(slug);
  const observer = observationPlans.get(slug);
  const drafts = (plan?.editions ?? (lookup ? ["official"] : [])).flatMap(edition => {
    const draft = reservationDraft(slug, edition, host);
    return draft ? [draft] : [];
  });
  if (!plan && !lookup && !host) return null;
  return (
    <details className="my-2 min-w-0 max-w-2xl rounded-lg border border-border px-3 py-2 text-sm text-foreground">
      <summary className="cursor-pointer font-semibold text-primary">
        {host && !plan ? "Check the server" : lookup ? "Check a provider match" : "Prepare a match check"}
      </summary>
      <div className="mt-3 space-y-3">
        {host && <div>
          <strong>{host.status}</strong>
          <p>Host · {host.host || "Base game"}{host.version && " · " + host.version}
            {host.archived && " · Stored on Rogly"}</p>
          <p>Client · {host.client}{host.build && " · Required build " + host.build}</p>
          {host.blocker && <p className="mt-2">{host.blocker}</p>}
          {host.before && <p className="mt-2">{host.before}</p>}
          {host.control && <><p className="mt-2 font-medium">What to rule out</p><p>{host.control}</p></>}
        </div>}
        {observer && host?.client === observer.edition && <div>
          <strong>{observer.replay ? "Check a private replay" : "Check a private test log"}</strong>
          <p>{observer.setup}</p>
          {observer.command && <code className={codeStyle}>{observer.command}</code>}
          <p>{observer.command ? "Run the first command from the platform folder. Save its single output line as observation.txt and check it below."
            : observer.replay ? "Run from the platform folder with the path to the original .orarep file (up to 64 MB)."
            : "Save only the observer lines in observation.txt and run this from the platform folder."}</p>
          <code className={codeStyle}>node --import tsx scripts/check-campaign-observation.ts {slug} {observer.edition} {observer.replay ? "match.orarep" : "observation.txt"}</code>
          <p>The check runs locally. It cannot identify players or award progress.</p>
        </div>}
        {(plan || lookup) && <>
          <div>
            <strong>{lookup ? "Link the lobby" : "Before the match"}</strong>
            <p>{plan?.setup ?? lookup?.setup}</p>
            {plan && <p>Use the exact edition ID <code>{plan.editions.join(" or ")}</code> in the reservation.</p>}
            {drafts.length > 0 && <div className="mt-2 space-y-2">
              <div className="flex flex-wrap gap-2">
                {drafts.map(({reservation}) => <a key={reservation.edition}
                  className="rounded-md border border-border px-3 py-1.5 font-medium text-primary hover:bg-muted"
                  download="reservation.json"
                  href={"data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(reservation, null, 2))}>
                  Download reservation · {reservation.edition === "official" ? "Base game" : reservation.edition}
                </a>)}
              </div>
              <p>Fill in the blanks locally before play. Check the build, map and sides against the room. Use Unix milliseconds for both time limits.</p>
              <p>Adjust the roster to match the room. Give each human a PlayBound ID and a separate game account ID. Keep these details private.</p>
              {drafts[0].sameMatch && <p>Use the same fresh value for attempt and match{plan?.prepare ? " (32 lowercase hexadecimal characters)" : ""}.</p>}
            </div>}
          </div>
          <div>
            <strong>Check the reservation</strong>
            <p>Run from the platform folder with a private reservation file.{lookup
              ? " Use the assigned match ID. This check does not contact the provider."
              : " Replace example paths with your own."}</p>
            <code className={codeStyle}>{command} --preflight</code>
            {plan?.prepare && <>
              <p className="mt-2">Write the order once in the private recorder folder before starting the round.</p>
              <code className={codeStyle}>{command} --prepare-{plan.prepare} recorder-folder</code>
            </>}
          </div>
          <div>
            <strong>After the match</strong>
            <p>{plan?.check ?? lookup?.check}</p>
            {plan?.window && <p>Replace START_MS and END_MS with the observed start and end times in Unix milliseconds.</p>}
            <code className={codeStyle}>{command} {plan ? "--capture " + captureArguments(plan).join(" ") : "--lookup"}</code>
          </div>
        </>}
        <p className="text-xs text-muted-foreground">
          {plan || lookup ? "Keep the roster and recordings private. These checks never award progress or activate a campaign."
            : "Startup only checks the server. Automatic scoring still needs a trusted result reader."}
        </p>
      </div>
    </details>
  );
}
