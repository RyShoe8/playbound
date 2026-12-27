import { GuideCrumbs, GuidePage, Shot } from "./parts";
import { features } from "./GuideEnd";
import { GuideLink } from "./GuideLink";
import type { ReactNode } from "react";
import "./diablo/diablo.css";
import "./couch/couch.css";
import "./catalog.css";

const copy = {
  compare: [
    "versus",
    "Comparisons",
    "Which game should you play?",
    "Compare the games side by side, then try three quick choices to see which one fits.",
  ],
  alternatives: [
    "diablo",
    "Alternatives",
    "Games like your favorites",
    "Start with a game you love. Pick what you want to keep and see what changes when you switch.",
  ],
  collections: [
    "couch",
    "Collections",
    "What are we playing tonight?",
    "Pick a lineup for your group, your hardware or the kind of night you have in mind.",
  ],
} as const;

export function Directory({ group, children }: { group: keyof typeof copy; children: ReactNode }) {
  const [look, name, heading, subheading] = copy[group];
  const [href, shot, label] = features[group];
  return (
    <GuidePage look={look} nav={[]} className="field directory">
      <header>
        <div className="wrap">
          <GuideCrumbs
            trail={[
              { name: "PlayBound", path: "/" },
              { name, path: `/${group}` },
            ]}
          />
          <div className="splash">
            <div>
              <h1>{heading}</h1>
              <p className="lead">{subheading}</p>
            </div>
            <GuideLink className="featured" href={href}>
              <Shot name={shot} />
              <div>
                <div className="kicker">Featured guide</div>
                <h2>{label} ↗</h2>
              </div>
            </GuideLink>
          </div>
        </div>
      </header>
      <section className="wrap shelves">{children}</section>
    </GuidePage>
  );
}
