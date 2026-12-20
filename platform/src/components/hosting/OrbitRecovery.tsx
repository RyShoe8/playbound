import Journal from "@/lib/models/OrbitJournal";
import dbConnect from "@/lib/db";
export async function OrbitRecovery({ owner }: { owner: string }) {
  let entries;
  try {
    await dbConnect();
    entries = await Journal.find({ owner })
      .select(
        "entry.id entry.stage entry.region entry.name entry.imported entry.plan.usd updatedAt",
      )
      .sort({ createdAt: -1 })
      .lean();
  } catch {
    return (
      <p role="status">
        Couldn’t check Orbit deployments. Verify running instances in the AWS
        console.
      </p>
    );
  }
  if (!entries.length) return null;
  return (
    <section className="my-4 space-y-2 rounded-xl border border-border bg-card p-5">
      <h2 className="font-semibold">Orbit · Amazon Lightsail</h2>
      <p className="text-sm">
        AWS bills you separately. Closing PlayBound, disconnecting a machine or
        cancelling your subscription won’t end those charges.
      </p>
      {entries.map(({ entry: d, updatedAt }) => (
        <div key={d.id} className="border-t border-border pt-2 text-sm">
          <strong className="break-all">{d.name}</strong> · {d.region} ·{" "}
          {d.imported
            ? "Imported instance"
            : "Quoted $" + d.plan.usd + "/month"}
          <p className="text-muted-foreground">
            Last recorded {new Date(updatedAt).toISOString().slice(0, 10)} ·{" "}
            {d.stage}
          </p>
        </div>
      ))}
      <p className="text-sm">
        Open My Servers → Orbit in the launcher to resume setup or manage a
        deployment.{" "}
        <a
          href="https://lightsail.aws.amazon.com/"
          rel="noreferrer"
          target="_blank"
          className="underline text-primary"
        >
          Check resources in AWS
        </a>
      </p>
    </section>
  );
}
