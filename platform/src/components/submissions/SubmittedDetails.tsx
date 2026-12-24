import dbConnect from "@/lib/db";
import GameSubmission from "@/lib/models/GameSubmission";
import { featureLabels, submissionUrlLabels, type SubmittedDetails as Details } from "@/lib/submissionFields";

export function SubmittedDetails({ item }: { item: Details }) {
  const features = item.features?.map(feature => featureLabels[feature]);
  return (
    <div className="mt-2 space-y-1 text-xs text-muted-foreground">
      {item.gameUrl && <p>
        {submissionUrlLabels[item.kind || "game"]} · <a href={item.gameUrl} target="_blank" rel="noreferrer" className="break-all font-semibold text-primary hover:underline">{item.gameUrl}</a>
      </p>}
      {item.website && item.website !== item.gameUrl && <p>
        Official website · <a href={item.website} target="_blank" rel="noreferrer" className="break-all font-semibold text-primary hover:underline">{item.website}</a>
      </p>}
      {!!item.genres?.length && <p>Genres · {item.genres.join(", ")}</p>}
      {!!features?.length && <p>Features · {features.join(", ")}</p>}
    </div>
  );
}

// Keep the submitter's original links and claims available to staff even when
// the draft type inherits its genres from the parent or has no feature fields.
export async function DraftSubmissionDetails({ draftId }: { draftId: string }) {
  await dbConnect();
  const item = await GameSubmission.findOne({ draftId, status: "approved" })
    .select("kind gameUrl website genres features").lean<Details>();
  if (!item) return null;
  return (
    <aside className="rounded-xl border border-border bg-card p-4">
      <h2 className="text-sm font-bold">Original submission</h2>
      <SubmittedDetails item={item} />
    </aside>
  );
}
