import { editionGuide } from "@/lib/controls/editionGuide";
import { controlProfileSchema } from "@/lib/controlProfiles/schema";
import { getVerifiedProfile } from "@/lib/controlProfiles/service";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";

export async function EditionControls({ game, edition }: { game: Game; edition: Edition }) {
  const platforms = edition.platforms?.length ? edition.platforms : game.platforms;
  if (!platforms?.includes("Windows")) return null;
  const guide = editionGuide(game.slug,edition,platforms);
  const fallback = guide ? (
    <details id="edition-controls" className="scroll-mt-28 rounded-xl border border-border bg-card px-5 open:pb-4">
      <summary className="cursor-pointer py-4 font-semibold">{guide.title}</summary>
      <p className="text-sm">{guide.description}</p>
      <dl className="my-3 divide-y divide-border text-sm">
        {guide.rows.map(([action,button]) => <div key={action} className="flex justify-between gap-3 py-2">
          <dt>{action}</dt><dd><kbd>{button}</kbd></dd>
        </div>)}
      </dl>
      <a className="text-sm text-primary underline" href={guide.source}>View original bindings</a>
    </details>
  ) : null;
  if (!process.env.MONGODB_URI) return fallback;
  const parsed = controlProfileSchema.safeParse(await getVerifiedProfile(game.slug, edition.slug));
  if (!parsed.success) return fallback;
  const profile = parsed.data;
  if (profile.status !== "verified" || profile.gameSlug !== game.slug ||
      (profile.editionSlug && profile.editionSlug !== edition.slug)) return fallback;
  const labels = new Map(profile.actions.map(action => [action.id, action.label]));
  const layers = [{name:"Standard", bindings:profile.bindings}, ...profile.contexts];
  return <details id="edition-controls" className="scroll-mt-28 rounded-xl border border-border bg-card px-5 open:pb-4">
    <summary className="cursor-pointer py-4 font-semibold">Controller mapping on Windows</summary>
    <p className="text-sm">PlayBound maps gamepad input to keyboard and mouse actions.
      {" "}{profile.editionSlug ? "Verified profile for this edition." : "This game-wide profile is inherited. Edition-specific testing is unconfirmed."}
      {" "}Profile version {profile.version}.</p>
    {profile.testedControllers.length > 0 && <p className="mt-2 text-sm">Controllers tested with this profile · {profile.testedControllers.join(", ")}</p>}
    {layers.map((layer,i) => layer.bindings.length > 0 && <section key={i} className="mt-4">
      <h3 className="text-sm font-bold">{layer.name}{"trigger" in layer && " · Hold " + layer.trigger}</h3>
      <dl className="divide-y divide-border text-sm">{layer.bindings.map((binding,index) => <div className="flex justify-between gap-3 py-2" key={index}>
        <dt>{labels.get(binding.actionId)}</dt><dd><kbd>{binding.physicalInput}</kbd></dd>
      </div>)}</dl>
    </section>)}
  </details>;
}
