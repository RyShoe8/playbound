import { editionIdentifier } from "@/lib/editionIdentifier";
import { cardInfo, InfoButton } from "@/components/catalog/CardInfo";
import { launcherPlayUrl, launcherUninstallUrl } from "@/lib/launcher";
import { editionSupportsPartyPlay } from "@/lib/multiplayer/support";
import { CoverImage } from "@/components/CoverImage";
import Link from "next/link";
import { MessagesSquare } from "@/components/icons";
import type { Game } from "@/lib/data/types";
import { editionTelemetryProps, type Edition } from "@/lib/editionTypes";
import { editionNeedsBase, externalPrerequisite } from "@/lib/editionInstalled";
import { resolveInstallAction } from "@/lib/editionInstall";
import { canOptimizeImage } from "@/lib/imageHosts";
import { GameArt } from "@/components/GameArt";
import { EditionInstallButton } from "./EditionInstallButton";
import {
  EditionPopulationBadge,
  EditionStatusBadge,
  EditionTypeBadge,
  VerificationBadge,
} from "./EditionBadges";
import { withOutboundUtm } from "@/lib/utm";
import { editionPagePath } from "@/lib/editionRedirects";

/**
 * One edition in a list: artwork, what it is, and what to do next, in a row
 * that stacks on narrow screens. Goes inside `.edition-list` (game-page.css).
 *
 * It lists only the features the original game does not have. The rest already
 * stands on the game page around it.
 */
export function EditionCard({
  game,
  edition,
  playingNow,
  quick, showGame = false,
  otherDevice = false,
}: {
  game: Game;
  edition: Edition;
  playingNow?: number;
  /** Name the parent game, for lists that mix editions of several games. */
  quick?: "installed" | "install";
  showGame?: boolean;
  otherDevice?: boolean;
}) {
  const action = resolveInstallAction(edition);
  const href = editionPagePath(game.slug, edition);
  const discord = edition.links.discord;
  const fallback = edition.branding.heroImage || edition.branding.logo || game.coverImage;
  const wide = edition.linkedArt?.wide;
  const art = wide && canOptimizeImage(wide) ? wide : edition.linkedArt?.logo || fallback || wide;
  // Match the launcher. Avoid downloading full-size art unless the cover fails.
  const backup = art === fallback ? wide : fallback;
  const about = edition.shortDescription || edition.description;
  const known = new Set((game.features ?? []).map((feature) => feature.toLowerCase()));
  const added = (edition.features ?? []).filter((feature) => !known.has(feature.toLowerCase())).slice(0, 4);
  const needsBase = editionNeedsBase(edition);
  const otherGame = externalPrerequisite(edition);
  // Written steps and missing recipes are explained on the edition's own page.
  const installable = !needsBase && !action.unavailableReason && action.kind !== "instructions";

  return (
    <article className="edition-card" data-pb-info={cardInfo({ title: edition.name, kind: editionIdentifier(edition),
      about, parent: game.title, year: edition.releaseYear, platforms: edition.platforms, features: added,
      playing: playingNow, details: [needsBase && "Base game required", edition.isStandalone && "Standalone"] })}>
      <InfoButton title={edition.name} />
      <Link href={href} className="edition-art" tabIndex={-1} aria-hidden>
        {art ? (
          <CoverImage src={art} logo={edition.linkedArt?.logo} fallback={backup} alt={`${game.title}: ${edition.name} artwork`} sizes="(max-width: 640px) 100vw, 216px" />
        ) : (
          <GameArt game={{...game, linkedArt: edition.linkedArt}} showTitle={false} className="absolute inset-0" />
        )}
      </Link>

      <div className="edition-info">
        <span className="pb-edition-id">{editionIdentifier(edition)}</span>
        <h3><Link href={href}>{edition.name}</Link></h3>
        {showGame && <p className="edition-game">{game.title}</p>}
        <div className="edition-facts">
          <EditionTypeBadge edition={edition} />
          <VerificationBadge level={edition.verificationLevel} verified={edition.verified} />
          <EditionStatusBadge edition={edition} />
          <EditionPopulationBadge edition={edition} population={playingNow} />
          {edition.version && <span className="min-w-0 [overflow-wrap:anywhere]">Version {edition.version.replace(/^v(?=\d)/i, "")}</span>}
        </div>
        {about && <p className="edition-about">{about}</p>}
        {added.length > 0 && (
          <ul className="game-features">
            {added.map((feature) => <li key={feature}>{feature}</li>)}
          </ul>
        )}
      </div>

      {quick ? <div className="edition-actions">
        {quick === "installed" ? <>
          <a href={launcherPlayUrl(game.slug,edition.slug)} className="game-tool game-tool-main">Play</a>
          {editionSupportsPartyPlay(edition) && <Link className="game-tool" href={`/friends?game=${encodeURIComponent(game.slug)}&edition=${encodeURIComponent(edition.slug)}`}>Party</Link>}
          <a className="game-tool" href={launcherUninstallUrl(game.slug,edition.slug)}>Uninstall</a>
        </> : action.kind === "launcher" && !action.unavailableReason && !otherDevice && !game.multiPassExclusive ?
          <EditionInstallButton action={{...action,label:"Install"}} telemetryProps={editionTelemetryProps(game,edition)} size="sm"/> :
          <Link className="game-tool game-tool-main" href={href+(action.kind==="instructions"?"?tab=install":"")}>{action.unavailableReason ? "Details" : "Install"}</Link>}
        {otherDevice && <p className="edition-note">Not made for this device</p>}
        {needsBase && quick!=="installed" && <p className="edition-note">Requires {game.title}</p>}
        {otherGame && <p className="edition-note capitalize">Requires {otherGame.replaceAll("-", " ")}</p>}
      </div> : <div className="edition-actions">
        {installable && (
          <EditionInstallButton action={action} telemetryProps={editionTelemetryProps(game, edition)} size="sm" />
        )}
        <Link href={href} className={installable ? "game-tool" : "game-tool game-tool-main"}>View edition</Link>
        {discord && (
          <a
            href={withOutboundUtm(discord, { campaign: "edition_page", content: edition.slug })}
            target="_blank"
            rel="noopener noreferrer"
            className="game-tool"
          >
            <MessagesSquare aria-hidden /> Community
          </a>
        )}
        {needsBase && <p className="edition-note">Needs the original game</p>}
        {otherDevice && <p className="edition-note">Not made for this device</p>}
      </div>}
    </article>
  );
}
