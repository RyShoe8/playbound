import Link from "next/link";
import { ExternalLink, Monitor, Terminal } from "@/components/icons";
import type { Game } from "@/lib/data/types";
import { getDeveloper } from "@/lib/developers";
import { isLauncherInstallable } from "@/lib/launcher";
import { sizeLabel } from "@/lib/seo";
import { DeviceAwareInstallCta } from "@/components/DeviceAwareInstallCta";
import { TelemetryAnchor } from "@/components/TelemetryAnchor";
import { deriveInstallSteps, deriveFaq } from "@/lib/enrich";
import { withOutboundUtm } from "@/lib/utm";

const PLATFORM_LABELS: Record<string, string> = {
  all: "All platforms",
  windows: "Windows",
  macos: "macOS",
  linux: "Linux",
};

/** Install guide body for the game hub Install tab (no page chrome). */
export async function GameInstallContent({ game }: { game: Game }) {
  const developer = await getDeveloper(game.developerSlug);
  const steps = game.installSteps?.length ? game.installSteps : deriveInstallSteps(game);
  const oneClick = isLauncherInstallable(game);
  const installFaq = game.faq?.length ? game.faq : deriveFaq(game);
  const websiteHref = withOutboundUtm(game.website, {
    campaign: "game_install",
    content: game.slug,
  });
  const releasesHref = game.githubRepo
    ? withOutboundUtm(`https://github.com/${game.githubRepo}/releases`, {
        campaign: "game_install",
        content: game.slug,
      })
    : null;

  return (
    <div className="space-y-10">
      <div>
        <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          How to install {game.title}
        </h2>
        <p className="mt-3 text-lg leading-relaxed text-muted-foreground">
          {game.title} is available on {game.platforms.join(", ")}.{" "}
          {game.sizeMB > 0 && `The download is about ${sizeLabel(game.sizeMB)}. `}
          {oneClick
            ? "On a computer, the fastest route is the PlayBound Launcher. On a phone or tablet, use the official store or site instead."
            : `Download it from the official site at ${game.website}.`}
        </p>
      </div>

      {oneClick&&<section className="game-panel"><h3 className="font-bold">Install with PlayBound</h3><p>Choose Install and open the launcher. If you own a store copy, finish signing in or locate it when prompted. Choose your drive, approve the required components and wait for Play to appear.</p></section>}
      <DeviceAwareInstallCta game={game} oneClick={oneClick} />

      <section>
        <h3 className="text-xl font-bold">{oneClick && game.installSteps?.length ? "Setup instructions" : "Installation steps"}</h3>
        {oneClick && game.website && <details className="pb-notes"><summary>Install manually</summary><p>Get {game.title} from <a className="text-primary underline" href={websiteHref}>the official site</a> or your store library. Follow the platform instructions there. If you want to use PlayBound afterward, choose Add to Library and locate the installed game.</p></details>}
        <ol className="mt-4 space-y-4">
          {steps.map((step, i) => (
            <li
              key={i}
              id={`step-${i + 1}`}
              className="rounded-xl border border-border bg-card p-5"
            >
              <div className="flex items-start gap-4">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                  {i + 1}
                </span>
                <div className="min-w-0">
                  {step.platform !== "all" && (
                    <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-primary uppercase">
                      <Monitor className="size-3" />
                      {PLATFORM_LABELS[step.platform] ?? step.platform}
                    </p>
                  )}
                  <p className="leading-relaxed break-words text-muted-foreground">{step.text}</p>
                  {step.command && (
                    <pre className="mt-3 overflow-x-auto rounded-lg bg-background p-3 text-xs">
                      <code className="flex items-center gap-2">
                        <Terminal className="size-3 shrink-0 text-primary" />
                        {step.command}
                      </code>
                    </pre>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {game.firstPlaySteps && game.firstPlaySteps.length > 0 && (
        <section>
          <h3 className="text-xl font-bold">First Play Guide</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Recommended first-time setup and configuration steps when launching {game.title}.
          </p>
          <ol className="mt-4 space-y-4">
            {game.firstPlaySteps.map((step, i) => (
              <li
                key={i}
                className="rounded-xl border border-primary/20 bg-primary/5 p-5"
              >
                <div className="flex items-start gap-4">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/20 text-xs font-bold text-primary">
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="leading-relaxed break-words text-foreground">{step.text}</p>
                    {step.command && (
                      <pre className="mt-3 overflow-x-auto rounded-lg bg-background p-3 text-xs">
                        <code className="flex items-center gap-2">
                          <Terminal className="size-3 shrink-0 text-primary" />
                          {step.command}
                        </code>
                      </pre>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {game.multiplayerGamingSteps && game.multiplayerGamingSteps.length > 0 && (
        <section>
          <h3 className="text-xl font-bold">Multiplayer Gaming Steps</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            How to join and navigate multiplayer lobbies and servers in {game.title}.
          </p>
          <ol className="mt-4 space-y-4">
            {game.multiplayerGamingSteps.map((step, i) => (
              <li
                key={i}
                className="rounded-xl border border-border bg-card p-5"
              >
                <div className="flex items-start gap-4">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold text-foreground">
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="leading-relaxed break-words text-muted-foreground">{step.text}</p>
                    {step.command && (
                      <pre className="mt-3 overflow-x-auto rounded-lg bg-background p-3 text-xs">
                        <code className="flex items-center gap-2">
                          <Terminal className="size-3 shrink-0 text-primary" />
                          {step.command}
                        </code>
                      </pre>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      <Link className="text-sm font-semibold text-primary underline" href={`/games/${game.slug}#system-requirements`}>
        Check system requirements and PC compatibility
      </Link>

      <section>
        <h3 className="text-xl font-bold">Install questions</h3>
        <div className="mt-3 divide-y divide-border rounded-xl border border-border bg-card">
          {installFaq.map((item) => (
            <div key={item.q} className="p-4">
              <h4 className="font-semibold">{item.q}</h4>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap gap-3 border-t border-border pt-6 text-sm">
        <TelemetryAnchor
          href={websiteHref}
          target="_blank"
          rel="noreferrer"
          event="official_download_clicked"
          properties={{ gameSlug: game.slug, url: websiteHref }}
          className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
        >
          Official {game.title} site <ExternalLink className="size-3.5" />
        </TelemetryAnchor>
        {releasesHref && (
          <TelemetryAnchor
            href={releasesHref}
            target="_blank"
            rel="noreferrer"
            event="official_download_clicked"
            properties={{
              gameSlug: game.slug,
              url: releasesHref,
            }}
            className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
          >
            Official releases <ExternalLink className="size-3.5" />
          </TelemetryAnchor>
        )}
        {developer && (
          <Link
            href={`/developers/${developer.slug}`}
            className="font-semibold text-primary hover:underline"
          >
            More from {developer.name}
          </Link>
        )}
      </div>
    </div>
  );
}
