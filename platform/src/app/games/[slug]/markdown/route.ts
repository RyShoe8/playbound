import { hardwareFacts, multiplayerFacts, releaseSummary } from "@/lib/publicFacts/details";
import { documentedSchemes, CONTROL_SCHEME_LABELS } from "@/lib/controls/types";
import { answersEnabled, answersFor } from "@/lib/publicFacts/store";
import { topics, kinds } from "@/lib/publicFacts/evidence";
import { guideHref, guidePublished } from "@/lib/publicFacts/guides";
import { gameAccessTiers } from "@/lib/access/tiers";
import { listPublicEditionsForGame } from "@/lib/editions";
import { gameOptions } from "@/lib/publicFacts/readiness";
import { factsEnabled, saveDirections, saveContents, technicalFacts } from "@/lib/publicFacts";
import { MULTIPLAYER_ADAPTERS } from "@/lib/multiplayer/adapters";
import { getGame } from "@/lib/catalog";
import { getDeveloper } from "@/lib/developers";
import { modsForGame } from "@/lib/mods";
import { availableComparisonsFeaturing } from "@/lib/comparisonsAvailable";
import { alternativePages } from "@/lib/data/alternatives";
import { issueForGame } from "@/lib/weekly";
import { SITE_URL, QUALITY_BAR } from "@/lib/site";
import { sizeLabel } from "@/lib/seo";

/**
 * Chrome-free markdown mirror of a game page.
 *
 * Gives fetching agents an unambiguous parse target — no nav, no scripts, no
 * layout. Cheap to generate because every fact already exists in the catalog.
 *
 * Also reachable as /games/{slug}.md via a rewrite in next.config.ts, since
 * that is the extension convention agents look for.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug: raw } = await params;
  const slug = raw.replace(/\.md$/, "");

  const game = await getGame(slug);
  if (!game) {
    return new Response("Not found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  const enabled = factsEnabled(game.slug);
  const [developer, mods, issue, cmps, tiers, editions] = await Promise.all([
    getDeveloper(game.developerSlug), modsForGame(game.slug), issueForGame(game.slug),
    availableComparisonsFeaturing(game.slug), gameAccessTiers(),
    enabled || answersEnabled(game.slug) ? listPublicEditionsForGame(game) : [],
  ]);
  const alts = alternativePages.filter((p) =>
    p.picks.some((pick) => pick.slug === game.slug)
  );

  const out: string[] = [];

  out.push(`# ${game.title}`);
  out.push("");
  out.push(`> ${game.tagline}`);
  out.push("");
  out.push(`Source: ${SITE_URL}/games/${game.slug}`);
  out.push("");

  out.push("## Facts");
  out.push("");
  if (game.engine) out.push(`- Engine: ${game.engine}`);
  out.push(`- License: ${game.license}`);
  const tier = tiers[game.slug];
  if (tier?.tier === "FREE") out.push("- Access: Free");
  if (tier?.tier === "VALUE") out.push("- Access: Requires ownership or purchase. Check the game page for options.");
  out.push(`- Genres: ${game.genres.join(", ")}`);
  out.push(`- Released: ${game.releaseYear}`);
  if (game.sizeMB > 0) out.push(`- Download size: ${sizeLabel(game.sizeMB)}`);
  out.push(`- Platforms: ${game.platforms.join(", ")}`);
  if (game.steamDeck) out.push("- Steam Deck: Compatible");
  if (developer) out.push(`- Developer: ${developer.name} (${developer.website})`);
  out.push(`- Official site: ${game.website}`);
  if (game.githubRepo) out.push(`- Source code: https://github.com/${game.githubRepo}`);
  out.push("");

  if (answersEnabled(game.slug)) {
    for (const item of await answersFor({ game, editions })) {
      out.push("## " + topics[item.scope.topic], "", item.answer, "", item.limitations, "",
        ...item.details.map(step => "- " + step),
        [kinds[item.kind], item.scope.platform, item.version, item.observed].filter(Boolean).join(" · "),
        "Source: " + item.source, "Reviewed by PlayBound " + item.published.slice(0,10), "");
      if (item.archive) out.push(item.archive.name + " SHA-256 " + item.archive.sha256);
      if (item.restore) out.push("Excluded: " + item.restore.excluded, "Restore result: " + item.restore.result);
      if (item.recommendedEdition) out.push("Recommended edition: " + item.recommendedEdition, item.audience ?? "");
      const { history, cadence } = releaseSummary(item);
      for (const change of history) out.push("- " + [change.date,change.version,change.source].join(" · "));
      if (cadence) out.push(cadence);
      if (item.guide) out.push(`Guide: ${SITE_URL}/games/${game.slug}/${item.scope.topic}`, "");
    }
  }
  if (enabled) {
    const { rows, matrix, ownership } = gameOptions(game, editions);
    if (ownership) out.push(ownership, "");
    for (const [key, value] of rows) {
      if (key !== "Available on" && key !== "Download size") out.push(`- ${key}: ${value}`);
    }
    const hardware = hardwareFacts({game});
    if (hardware.length) out.push("## Hardware requirements and sources", "", ...hardware.map(([k,v]) => "- " + k + ": " + v), "");
    const online = multiplayerFacts({game});
    if (online) out.push(online, "");
    const layouts = documentedSchemes(game.controls).filter(s => s.supported && s.bindings?.length);
    if (layouts.length) {
      out.push("## Controls", "");
      for (const layout of layouts) {
        out.push("- " + [CONTROL_SCHEME_LABELS[layout.scheme], layout.layout, layout.bindings.length + " bindings",
          layout.verified && "Verified", layout.notes].filter(Boolean).join(" · "));
      }
      out.push("See the layouts at " + SITE_URL + guideHref(game, "controls"), "");
    }
    if (matrix) {
      out.push("## Edition differences", "");
      matrix.choices.forEach((choice, index) => {
        out.push(`### ${choice.name}`, "", `Source: ${SITE_URL}${choice.href}`);
        for (const row of matrix.rows) out.push(`- ${row.label}: ${row.values[index]}`);
        out.push("");
      });
    }
    const { saves, setup } = technicalFacts(game);
    if (saves.length) {
      out.push("## Where to find your saves", "");
      for (const save of saves) {
        out.push(`- ${save.system}: ${[save.selection, ...save.paths.map(saveDirections)].filter(Boolean).join(" ")}`);
        if (save.filtered) out.push("  - " + saveContents(save.included));
      }
      out.push("", "Close the game before copying saves. Keep a backup in case a different edition can’t read them.", "");
    }
    if (setup.length) {
      out.push("## Launcher configuration", "", ...setup.map(s => `- ${s.system}: ${s.detail}`), "");
    }
    if (Object.hasOwn(MULTIPLAYER_ADAPTERS, game.slug)) {
      out.push(`Play with friends: ${SITE_URL}/play-with-friends/${game.slug}`, "");
    }
    out.push(`How we check game details: ${SITE_URL}/standards#catalog-evidence`, "");
  }

  const verdict = game.qualityBar?.verdict?.trim();
  const payoff = game.verdictHighlight?.trim();
  if (verdict || payoff) {
    out.push("## Our Verdict", "");
    if (verdict) out.push(verdict, "");
    if (payoff && payoff !== verdict && payoff !== game.thatOneThing) out.push(payoff, "");
  }
  if (game.qualityBar) {
    out.push("## PlayBound Bar assessment", "");
    for (const criterion of QUALITY_BAR) {
      out.push(
        `- [${game.qualityBar[criterion.key] ? "x" : " "}] ${criterion.title}`
      );
    }
    if (game.qualityBar.lastVerified) {
      out.push("");
      out.push(`Last verified: ${game.qualityBar.lastVerified}`);
    }
    out.push("");
    out.push(`Standard: ${SITE_URL}/standards`);
    out.push("");
  }

  out.push("## About");
  out.push("");
  out.push(game.longDescription || game.description);

  if (game.thatOneThing) {
    out.push("", "## That One Thing", "", game.thatOneThing);
  }
  out.push("");

  if (game.whyWePickedIt) {
    out.push("## Why PlayBound picked it");
    out.push("");
    out.push(game.whyWePickedIt);
    out.push("");
  }

  if (game.bestFor?.length) {
    out.push("## Best for");
    out.push("");
    for (const item of game.bestFor) out.push(`- ${item}`);
    out.push("");
  }

  if (game.notFor?.length) {
    out.push("## Not for");
    out.push("");
    for (const item of game.notFor) out.push(`- ${item}`);
    out.push("");
  }

  out.push("## Features");
  out.push("");
  for (const f of game.features) out.push(`- ${f}`);
  out.push("");

  if (game.soundtrack) {
    const st = game.soundtrack;
    out.push("## Soundtrack");
    out.push("");
    if (st.composers.length) out.push(`- Music by: ${st.composers.map((name) => {
      const url = st.composerLinks?.find((l) => l.composer === name)?.url;
      return url ? `[${name}](${url})` : name;
    }).join(", ")}`);
    if (typeof st.includedWithGame === "boolean") {
      out.push(`- Included with the game: ${st.includedWithGame ? "yes" : "no"}${st.includedNote ? ` (${st.includedNote})` : ""}`);
    } else if (st.includedNote) {
      out.push(`- ${st.includedNote}`);
    }
    for (const link of st.links) {
      out.push(`- [${link.label}](${link.url}) — ${link.kind}${link.price ? `, ${link.price}` : ""}`);
    }
    if (st.summary) out.push("", st.summary);
    out.push("");
  }

  out.push("## System requirements");
  out.push("");
  out.push(`- Minimum: ${game.systemRequirements.min}`);
  out.push(`- Recommended: ${game.systemRequirements.recommended}`);
  out.push("");

  if (game.installSteps?.length) {
    out.push("## Installation");
    out.push("");
    game.installSteps.forEach((step, i) => {
      const prefix = step.platform === "all" ? "" : `(${step.platform}) `;
      out.push(`${i + 1}. ${prefix}${step.text}`);
      if (step.command) out.push(`   \`${step.command}\``);
    });
    out.push("");
  }
  out.push(`Full install guide: ${SITE_URL}${guideHref(game, "install")}`);
  if (guidePublished(game, "controls")) out.push(`Controls: ${SITE_URL}${guideHref(game, "controls")}`);
  out.push("");

  if (game.faq?.length) {
    out.push("## FAQ");
    out.push("");
    for (const item of game.faq) {
      out.push(`### ${item.q}`);
      out.push("");
      out.push(item.a);
      out.push("");
    }
  }

  if (mods.length) {
    out.push("## Mods and add-ons");
    out.push("");
    for (const mod of mods) {
      out.push(`- [${mod.title}](${SITE_URL}/mods/${mod.slug}): ${mod.tagline}`);
    }
    out.push("");
  }

  if (cmps.length || alts.length) {
    out.push("## Related comparisons");
    out.push("");
    for (const c of cmps) {
      out.push(`- [${c.title}](${SITE_URL}/compare/${c.slug}): ${c.verdict}`);
    }
    for (const a of alts) {
      out.push(`- [${a.title}](${SITE_URL}/alternatives/${a.slug})`);
    }
    out.push("");
  }

  if (issue) {
    out.push("## PlayBound Weekly");
    out.push("");
    out.push(
      `Featured in week ${issue.week} of ${issue.year} (${issue.publishedAt}): ${SITE_URL}/weekly/${issue.slug}`
    );
    out.push("");
  }

  if (game.launchMethods.includes("server")) {
    out.push(`Live multiplayer servers: ${SITE_URL}/games/${game.slug}/servers`);
    out.push("");
  }

  return new Response(out.join("\n"), {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "link": `<${SITE_URL}/games/${game.slug}>; rel="canonical"`,
      "cache-control": enabled || answersEnabled(game.slug) ? "no-store" : "public, max-age=3600, s-maxage=3600",
    },
  });
}
