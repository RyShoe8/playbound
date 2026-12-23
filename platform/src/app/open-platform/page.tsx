import { FeatureStory } from "@/components/FeatureStory";
import Link from "next/link";
import type { Metadata } from "next";
import {
  ArrowRight,
  CheckCircle2,
  Code2,
  Download,
  Gamepad2,
  GitPullRequest,
  Layers,
  Radio,
  ShieldCheck,
  Terminal,
  Zap,
} from "@/components/icons";
import { Badge, SectionHeader } from "@/components/ui/bits";
import { pageMetadata } from "@/lib/seo";
import { JsonLd, graph, breadcrumbSchema, ORGANIZATION_ID } from "@/components/JsonLd";
import { absoluteUrl } from "@/lib/site";

function GitHubIcon({ className }: { className?: string }) {
  return (
    <svg
      role="img"
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className || "size-4"}
    >
      <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z" />
    </svg>
  );
}

export const metadata: Metadata = pageMetadata({
  title: "Open Platform — How the PlayBound Launcher Works",
  description:
    "See how PlayBound installs games, handles optional controller and networking tools, and separates the open-source launcher from game files.",
  path: "/open-platform",
});

const GITHUB_REPO_URL = "https://github.com/RyShoe8/playbound";

const guarantees = [
  {
    icon: Code2,
    badge: "Source code",
    title: "Read the launcher code",
    text: "See how the desktop app finds an installed game, checks for an update and starts the process on your computer.",
    highlight: "Build the launcher yourself",
  },
  {
    icon: Zap,
    badge: "Setup",
    title: "Choose the tools you need",
    text: "The optional controller driver lets a remote player take a local seat. The networking tool connects players across homes for LAN games.",
    highlight: "Skip optional setup until you need it",
  },
  {
    icon: GitPullRequest,
    badge: "Community",
    title: "Help a game run better",
    text: "Found a launch issue on your PC? Share the game, edition, operating system and steps to reproduce it so others can check the fix.",
    highlight: "Report a bug or propose a code change",
  },
  {
    icon: ShieldCheck,
    badge: "Downloads",
    title: "Know where the files come from",
    text: "Each install recipe directs the launcher to the game files it needs. Some community engines require data from a copy you already own.",
    highlight: "Check game requirements before installing",
  },
];

export default function OpenPlatformPage() {
  return (
    <div className="space-y-16 px-4 py-8 sm:px-6 lg:px-8">
      <JsonLd
        data={graph(
          {
            "@type": "AboutPage",
            name: "PlayBound Open Platform & Architecture",
            url: absoluteUrl("/open-platform"),
            description:
              "The open-source foundation, trust guarantees, and modular architecture behind PlayBound.",
            publisher: { "@id": ORGANIZATION_ID },
          },
          breadcrumbSchema([
            { name: "Home", path: "/" },
            { name: "Open Platform", path: "/open-platform" },
          ])
        )}
      />

      <FeatureStory screenshot src="/launcher-screens/first-run-windows.png" alt="Windows setup showing separate choices for ViGEmBus controller support and NetBird networking"
        label="On first launch" caption="Choose the controller driver, private networking or both. You can skip this step and come back when a game needs it.">
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand">
              <Code2 className="size-3" /> Open Platform
            </Badge>
            <Badge tone="neutral">
              <ShieldCheck className="size-3 text-play" /> Trust & Architecture
            </Badge>
            <Badge tone="neutral">MIT License</Badge>
          </div>

          <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl text-foreground">
            See what the launcher does on your PC.
          </h1>
          <p className="text-lg leading-relaxed text-muted-foreground">
            Installing a game means trusting software with your files. We publish the launcher’s
            source code so you can see how it downloads games, handles updates and connects friends.
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-2">
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-full bg-foreground px-6 py-3 text-sm font-bold text-background transition-all hover:bg-foreground/90 hover:shadow-lg"
            >
              <GitHubIcon className="size-4" /> View on GitHub
            </a>
            <Link
              href="/launcher"
              className="inline-flex items-center gap-2 rounded-full border border-border bg-secondary/80 px-6 py-3 text-sm font-bold text-foreground transition-all hover:bg-secondary"
            >
              <Download className="size-4 text-primary" /> Download Launcher
            </Link>
          </div>
        </div>
      </FeatureStory>

      <section className="space-y-6">
        <SectionHeader title="What you control" subtitle="From optional setup to contributing a fix, here’s where you have a say." />

        <div className="grid gap-4 sm:grid-cols-2">
          {guarantees.map((g) => {
            const Icon = g.icon;
            return (
              <div
                key={g.title}
                className="flex flex-col justify-between rounded-2xl border border-border bg-card/60 p-6 transition-all hover:-translate-y-1 hover:border-primary/50 hover:bg-card"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex size-12 items-center justify-center rounded-xl bg-primary/15 text-primary">
                      <Icon className="size-6" />
                    </div>
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                      {g.badge}
                    </span>
                  </div>

                  <h3 className="text-lg font-bold text-foreground">{g.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{g.text}</p>
                </div>

                <div className="mt-6 border-t border-border/60 pt-3">
                  <span className="text-xs font-semibold text-primary">{g.highlight}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Architecture Visualized */}
      <section className="rounded-3xl border border-border bg-gradient-to-b from-card to-background p-6 sm:p-10 lg:p-12 space-y-8">
        <div className="max-w-2xl space-y-2">
          <Badge tone="brand">
            <Layers className="size-3" /> Visual Architecture
          </Badge>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            What happens when you click Install?
          </h2>
          <p className="text-sm text-muted-foreground">
            The launcher reads a recipe, downloads the required files and starts the game. The game’s own license still applies.
          </p>
        </div>

        {/* Visual Architecture Diagram */}
        <div className="grid gap-4 lg:grid-cols-3">
          {/* Layer 1 */}
          <div className="relative rounded-2xl border-2 border-primary/40 bg-card p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-primary/20 px-3 py-1 text-xs font-bold text-primary">
                Layer 1: Client Core
              </span>
              <GitHubIcon className="size-5 text-muted-foreground" />
            </div>
            <h3 className="mt-4 text-xl font-extrabold">Open Launcher Core</h3>
            <p className="mt-2 text-xs text-muted-foreground">
              Electron runtime, local save snapshots, 7-Zip package extractor, SHA-256 verification, and hardware compatibility checks.
            </p>
            <ul className="mt-4 space-y-1.5 text-xs text-foreground/90 font-medium">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="size-3.5 text-play" /> 100% Open source repository
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="size-3.5 text-play" /> Encrypted local credential vault
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="size-3.5 text-play" /> Strict domain & execution sandbox
              </li>
            </ul>
          </div>

          {/* Layer 2 */}
          <div className="relative rounded-2xl border border-border bg-card/60 p-6">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-secondary px-3 py-1 text-xs font-bold text-muted-foreground">
                Layer 2: Standard API
              </span>
              <Radio className="size-5 text-primary" />
            </div>
            <h3 className="mt-4 text-xl font-extrabold">Manifest & Discovery API</h3>
            <p className="mt-2 text-xs text-muted-foreground">
              Dynamic JSON manifests that describe download mirrors, checksums, launch flags, mod folders, and server status.
            </p>
            <ul className="mt-4 space-y-1.5 text-xs text-foreground/90 font-medium">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="size-3.5 text-play" /> Declarative installation recipes
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="size-3.5 text-play" /> Live server pinging & telemetry
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="size-3.5 text-play" /> Community contribution via PRs
              </li>
            </ul>
          </div>

          {/* Layer 3 */}
          <div className="relative rounded-2xl border border-border bg-card/60 p-6">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-secondary px-3 py-1 text-xs font-bold text-muted-foreground">
                Layer 3: Content Ecosystem
              </span>
              <Gamepad2 className="size-5 text-accent" />
            </div>
            <h3 className="mt-4 text-xl font-extrabold">Independent Games & IP</h3>
            <p className="mt-2 text-xs text-muted-foreground">
              Community source ports, retro classics, and custom first-party multiplayer experiences running in standalone repositories.
            </p>
            <ul className="mt-4 space-y-1.5 text-xs text-foreground/90 font-medium">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="size-3.5 text-play" /> Respects original game creators
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="size-3.5 text-play" /> Separate IP & licensing boundaries
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="size-3.5 text-play" /> Zero proprietary lock-in
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Dual CTA: For Players vs For Developers */}
      <section className="grid gap-6 sm:grid-cols-2">
        {/* For Players */}
        <div className="flex flex-col justify-between rounded-3xl border border-border bg-gradient-to-br from-card via-card to-primary/10 p-8 sm:p-10">
          <div className="space-y-4">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-play/20 text-play">
              <Gamepad2 className="size-6" />
            </div>
            <h3 className="text-2xl font-extrabold tracking-tight">For Players</h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Get one-click installs for classic games, community multiplayer source ports, automatic save syncing, and frictionless party lobbies.
            </p>
          </div>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/launcher"
              className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-bold text-primary-foreground transition-all hover:brightness-110"
            >
              <Download className="size-4" /> Download Launcher
            </Link>
            <Link
              href="/discover"
              className="inline-flex items-center gap-2 rounded-full border border-border bg-secondary px-6 py-3 text-sm font-bold text-foreground transition-all hover:bg-secondary/80"
            >
              Browse Games
            </Link>
          </div>
        </div>

        {/* For Developers & Modders */}
        <div className="flex flex-col justify-between rounded-3xl border border-border bg-gradient-to-br from-card via-card to-foreground/5 p-8 sm:p-10">
          <div className="space-y-4">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-foreground/10 text-foreground">
              <Terminal className="size-6" />
            </div>
            <h3 className="text-2xl font-extrabold tracking-tight">For Developers & Source Porters</h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Have an engine port, total conversion mod, or freeware recreation? Submit a manifest recipe to bring seamless installs and multiplayer lobbies to thousands of players.
            </p>
          </div>

          <div className="mt-8 flex flex-wrap gap-3">
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-full bg-foreground px-6 py-3 text-sm font-bold text-background transition-all hover:bg-foreground/90"
            >
              <GitHubIcon className="size-4" /> Contribute on GitHub
            </a>
            <Link
              href="/submit-game"
              className="inline-flex items-center gap-2 rounded-full border border-border bg-secondary px-6 py-3 text-sm font-bold text-foreground transition-all hover:bg-secondary/80"
            >
              Submit a Game <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
