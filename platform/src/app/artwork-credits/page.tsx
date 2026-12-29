import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Artwork credits",
  description: "Artists, projects and sources for artwork shown in PlayBound.",
};

const projects = [
  ["LegacyDDON", "https://legacyddon.com/"],
  ["Movie Battles II Team", "https://www.moviebattles.org/"],
  ["OpenE2140", "https://opene2140.net/"],
  ["OpenGothic", "https://github.com/Try/OpenGothic"],
  ["OpenSGolf", "https://crspytopgn.github.io/opensgolf/"],
  ["VCMI Team", "https://vcmi.eu/"],
];

const link = "text-primary underline underline-offset-4";

export default function ArtworkCredits() {
  return (
    <article className="mx-auto max-w-3xl space-y-8 px-5 py-12">
      <h1 className="text-3xl font-bold">Artwork credits</h1>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">0 A.D.</h2>
        <p>
          <a className={link} href="https://play0ad.com/media/screenshots/">Babylon Paradise</a>
          {" "}by <a className={link} href="https://play0ad.com/press/">Wildfire Games</a>
          {" "}is licensed under{" "}
          <a className={link} href="https://creativecommons.org/licenses/by-sa/3.0/">
            Creative Commons Attribution-ShareAlike 3.0
          </a>.
          PlayBound fits the screenshot to different screens. Cropped versions of this image
          use the same license.
        </p>
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Community artwork</h2>
        <p>These projects provide screenshots, title art or logos for their editions.</p>
        <ul className="grid gap-3 sm:grid-cols-2">
          {projects.map(([name, href]) => (
            <li key={href}><a className={link} href={href}>{name}</a></li>
          ))}
        </ul>
      </section>
      <p className="text-sm text-muted-foreground">
        Store artwork comes from the games’ listings on Steam and GOG. The license above
        applies only to the named 0 A.D. image.
      </p>
    </article>
  );
}
