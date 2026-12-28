import { ArrowUpRight, CheckCircle2, Download, Headphones, Info, Music, Play, ShoppingCart, type IconType } from "@/components/icons";
import type { GameSoundtrack as Soundtrack, SoundtrackLinkKind } from "@/lib/data/types";
import { creditParts, linkParts } from "@/lib/soundtrackDisplay";

const GROUPS: { kind: SoundtrackLinkKind; heading: string; action: string; Icon: IconType }[] = [
  { kind: "free", heading: "Download", action: "Free download", Icon: Download },
  { kind: "paid", heading: "Buy the album", action: "Buy", Icon: ShoppingCart },
  { kind: "stream", heading: "Listen", action: "Listen", Icon: Headphones },
  { kind: "video", heading: "Music videos", action: "Watch", Icon: Play },
];

const METER = [34, 58, 82, 46, 94, 68, 38, 74, 100, 56, 80, 42, 64, 30];

/**
 * Composer credits, whether the music comes with the game, and official places
 * to get it. The launcher draws the same panel in launcher/renderer/soundtrack.js.
 */
export function GameSoundtrack({ title, soundtrack, source }: { title: string; source?: "Base game" | "Edition"; soundtrack?: Soundtrack | null }) {
  if (!soundtrack) return null;
  const groups = GROUPS.map((group) => ({
    ...group,
    links: (soundtrack.links ?? []).filter((link) => link.kind === group.kind),
  })).filter((group) => group.links.length > 0);
  const included = soundtrack.includedWithGame;

  return (
    <section id="soundtrack" className="soundtrack game-panel scroll-mt-24">
      <div className="soundtrack-top">
        <div className="soundtrack-meter" aria-hidden>
          {METER.map((height, i) => <i key={i} style={{ height: `${height}%` }} />)}
        </div>
        <div className="soundtrack-head">
          <span className="soundtrack-mark" aria-hidden><Music /></span>
          <div>
            <h2>Soundtrack</h2>
            {source && <p className="soundtrack-included">{source} · {title}</p>}
            {(typeof included === "boolean" || soundtrack.includedNote) && (
              <p className="soundtrack-included" data-included={included === false ? "no" : undefined}>
                {included === true && <><CheckCircle2 /><strong>Included with the game</strong></>}
                {included === false && <><Info /><strong>Available separately</strong></>}
                {soundtrack.includedNote && <span>{soundtrack.includedNote}</span>}
              </p>
            )}
          </div>
        </div>
        {soundtrack.composers.length > 0 && (
          <div className="soundtrack-credits">
            <p className="soundtrack-credits-label">Music by</p>
            <ul className="soundtrack-people">
              {soundtrack.composers.map((credit, i) => {
                const { name, detail } = creditParts(credit);
                const url = soundtrack.composerLinks?.find((l) => l.composer === credit)?.url;
                const text = <>{name}{detail && <small>{detail}</small>}</>;
                return (
                  <li key={`${credit}-${i}`}>
                    {url ? (
                      <a className="soundtrack-person" href={url} target="_blank" rel="noopener noreferrer">
                        {text}<ArrowUpRight />
                      </a>
                    ) : <span className="soundtrack-person">{text}</span>}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {soundtrack.summary && <p className="soundtrack-summary">{soundtrack.summary}</p>}
      </div>
      {groups.length > 0 && (
        <div className="soundtrack-links">
          {groups.map(({ kind, heading, action, Icon, links }) => (
            <div key={kind} className="soundtrack-group" data-kind={kind}>
              <h3>{heading}</h3>
              <ul>
                {links.map((link) => {
                  const { name, source } = linkParts(link);
                  return (
                    <li key={link.url}>
                      <a
                        className="soundtrack-link"
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${action}: ${title} soundtrack, ${link.label}${link.price ? `, ${link.price}` : ""}`}
                      >
                        <span className="soundtrack-link-icon" aria-hidden><Icon /></span>
                        <span className="soundtrack-link-text"><b>{name}</b>{source && <small>{source}</small>}</span>
                        {link.price && <span className="soundtrack-price">{link.price}</span>}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
