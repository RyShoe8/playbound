import { ControlTypeSwitcher } from "./ControlTypeSwitcher";
import { CONTROL_SCHEME_BLURBS, CONTROL_SCHEME_LABELS, documentedSchemes, groupBindings } from "@/lib/controls/types";
import type { Game } from "@/lib/data/types";
import { classifyControlSupport, getVerifiedProfile } from "@/lib/controlProfiles/service";
import { controlProfileSchema } from "@/lib/controlProfiles/schema";
import { ControlSupportBadge } from "@/components/ControlSupportBadge";

export async function GameControlsContent({ game }: { game: Game }) {
  const hasNativeSupport = documentedSchemes(game.controls).some(
    (s) => s.scheme === "controller" && s.supported && (!s.layout || s.layout === "Default layout") && !/PlayBound Controls/i.test(s.sourceLabel || "")
  );
  const supportLevel = await classifyControlSupport(game.slug, "official", hasNativeSupport);
  const guideMode = game.controls?.guideMode;
  const setupLabel = guideMode === "manual" ? "Manual mapping guide"
    : guideMode === "setup" ? "Controller setup" : guideMode === "writer" ? "Launcher configuration"
    : guideMode === "wheel" ? "Steering wheel" : guideMode === "flightstick" ? "Flightstick"
    : guideMode === "touch" ? "Touch controls" : guideMode === "keyboard" ? "Keyboard and mouse" : null;
  const parsedProfile = supportLevel === "playbound_enhanced"
    ? controlProfileSchema.safeParse(await getVerifiedProfile(game.slug, "official"))
    : null;
  const playBoundProfile = parsedProfile?.success ? parsedProfile.data : null;
  const actionLabels = new Map(playBoundProfile?.actions.map((action) => [action.id, action.label]) ?? []);

  return <div className="w-full space-y-8">
    <header className="space-y-3"><h2 className="text-2xl font-extrabold tracking-tight">{game.title} controls</h2>{setupLabel && !playBoundProfile ? <span className="inline-block rounded-md border px-2 py-1 text-sm">{setupLabel}</span> : <ControlSupportBadge level={supportLevel} />}<p className="text-muted-foreground">Check the layout before you play. Suggested assignments require manual setup. PlayBound layouts use the default PC keys. Custom key assignments may change what each button does.</p>{game.controls?.notes ? <p className="max-w-2xl rounded-lg border border-border bg-muted/40 p-3 text-sm">{game.controls.notes}</p> : null}</header>
    <ControlTypeSwitcher key={game.slug} options={[
    ...(playBoundProfile ? [{ id: "playbound", label: "PlayBound Controls", content: <section className="rounded-xl border border-primary/30 bg-primary/5 p-5">
      <h3 className="text-lg font-semibold">PlayBound Controls layout</h3>
      <p className="mt-1 text-sm text-muted-foreground">Choose Controller at launch on Windows to use this keyboard and mouse layout.</p>
      {playBoundProfile.notes && <p className="mt-2 text-sm">{playBoundProfile.notes}</p>}
      <dl className="mt-4 grid gap-2 sm:grid-cols-2">{playBoundProfile.bindings.map((binding) => (
        <div key={`${binding.physicalInput}:${binding.actionId}`} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2 text-sm">
          <dt><kbd className="font-mono text-xs font-semibold">{binding.physicalInput.replaceAll("_", " ")}</kbd></dt>
          <dd className="text-right text-muted-foreground">{actionLabels.get(binding.actionId) || binding.actionId}</dd>
        </div>
      ))}</dl>
    </section> }] : []),
    ...(!playBoundProfile && game.controls?.manualLayout?.length ? [{
      id: "manual", label: "Manual layout", content: <section className="space-y-3">
        <h3 className="font-bold">Suggested one-to-one assignments</h3>
        <p>Use these as a reference where your game permits remapping. PlayBound does not apply these assignments automatically.</p>
        <dl className="grid gap-2 sm:grid-cols-2">{game.controls.manualLayout.map(b =>
          <div key={b.action} className="flex justify-between gap-3 rounded-lg border p-3">
            <dt>{b.action}</dt><dd className="font-semibold">{b.input}</dd>
          </div>)}</dl>
      </section>,
    }] : []),
    ...documentedSchemes(game.controls).map((block) => ({ id: block.scheme, label: CONTROL_SCHEME_LABELS[block.scheme], content: <section key={block.scheme} className="space-y-4">
      <div className="space-y-1"><h3 className="text-lg font-semibold">{CONTROL_SCHEME_LABELS[block.scheme]}</h3><p className="text-sm text-muted-foreground">{block.supported ? (block.layout || CONTROL_SCHEME_BLURBS[block.scheme]) : `${game.title} does not support this input method.`}</p></div>
      {block.notes ? <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm">{block.notes}</p> : null}
      {groupBindings(block.bindings).map(({ group, bindings }) => <div key={group} className="overflow-x-auto"><table className="w-full border-collapse text-sm"><caption className="pb-2 text-left font-semibold">{group} — {CONTROL_SCHEME_LABELS[block.scheme]}</caption><thead><tr className="border-b border-border text-left"><th scope="col" className="py-2 pr-4 font-semibold">Action</th><th scope="col" className="py-2 font-semibold">{block.layout === "Suggested layout" ? "Suggested input" : block.layout === "Launcher configuration" ? "Launcher input" : "Default input"}</th></tr></thead><tbody>{bindings.map((binding) => <tr key={`${binding.action}-${binding.input}`} className="border-b border-border/50"><th scope="row" className="py-2 pr-4 text-left font-normal">{binding.action}{binding.note ? <span className="block text-xs text-muted-foreground">{binding.note}</span> : null}</th><td className="py-2"><kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs">{binding.input}</kbd></td></tr>)}</tbody></table></div>)}
      {block.sourceUrl ? <p className="text-xs text-muted-foreground">Source: <a href={block.sourceUrl} rel="nofollow noopener noreferrer" target="_blank" className="underline">{block.sourceLabel || "Control reference"}</a>{block.verified ? " · verified against the game by PlayBound" : null}</p> : block.verified ? <p className="text-xs text-muted-foreground">Verified against the game by PlayBound.</p> : null}
    </section> })),
    ]} />
  </div>;
}
