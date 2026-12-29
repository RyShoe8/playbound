import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Artwork credits",
  description: "Artists, projects and sources for artwork shown in PlayBound.",
};

const projects = [
  ["Asuna", "https://content.luanti.org/packages/EmptyStar/asuna/"],
  ["Crossfire · Huor", "https://www.moddb.com/mods/crossfire/images/in-game-screenshots"],
  ["Daggerfall Workshop", "https://www.dfworkshop.net/daggerfall-unity-1-0-release/"],
  ["Discovery Freelancer · jammi", "https://www.moddb.com/mods/discovery-freelancer/images/corsairs-patrol-omicron-theta"],
  ["D1X-Rebirth · Retro mode", "https://github.com/dxx-rebirth/dxx-rebirth/blob/3701664cf381e2ddef28c79ee9aa304b3d08d293/d1x-rebirth/io.github.dxx_rebirth.dxx_rebirth.d1x-rebirth.metainfo.xml"],
  ["DuneCity", "https://dunelegacy.com/dune-city.html"],
  ["Exile", "https://content.luanti.org/packages/Mantar/exile/"],
  ["FDFMOD · Gorasu and the FDF Mod Team", "https://www.moddb.com/mods/finnish-defence-forces-mod-13-for-arma-cold-war-assault-remastered/images/image-8"],
  ["Forged Alliance Forever", "https://github.com/FAForever/website"],
  ["Freelancer HD Edition", "https://github.com/FLHDE/freelancer-hd-edition"],
  ["Freelancer HD Edition · Omicron Alpha by BC46", "https://www.moddb.com/mods/freelancer-hd-edition/images/omicron-alpha"],
  ["LegacyDDON · White Dragon Temple", "https://www.legacyddon.com/news/treasure-lots-pawns-and-clan-dungeons"],
  ["Mineclonia", "https://content.luanti.org/packages/ryvnf/mineclonia/"],
  ["Movie Battles II Team", "https://www.moviebattles.org/"],
  ["Nemesis of Katarn · Livingdeadjedi, screenshot by theunbeholden", "https://www.moddb.com/mods/nemesis-of-katarn/images/nemesis-of-katarn-sneak-peak105"],
  ["NodeCore", "https://content.luanti.org/packages/Warr1024/nodecore/"],
  ["OpenE2140", "https://opene2140.net/"],
  ["OpenGothic", "https://github.com/Try/OpenGothic"],
  ["OpenRA", "https://www.openra.net/"],
  ["OpenSGolf", "https://crspytopgn.github.io/opensgolf/"],
  ["Project Quarm", "https://projectquarm.com/"],
  ["Severed Chains", "https://legendofdragoon.org/projects/severed-chains/"],
  ["Slipstream 5000 Unity", "https://github.com/Santorayo3/slipstream"],
  ["Stardew Valley Unlimited Players · Armitxes", "https://www.curseforge.com/stardewvalley/mods/unlimited-players/gallery"],
  ["SWG Legends", "https://swglegends.com/"],
  ["SWG Restoration", "https://swgr.org/"],
  ["Thrawn’s Revenge", "https://thrawnsrevenge.com/media/screenshots"],
  ["UnMech3 · Sake906", "https://www.moddb.com/mods/unmech3/images/desoridge-1"],
  ["VCMI Team", "https://vcmi.eu/"],
  ["VoxeLibre", "https://content.luanti.org/packages/Wuzzy/mineclone2/"],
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
        <h2 className="text-xl font-semibold">Freedoom</h2>
        <p>
          The <a className={link} href="https://freedoom.github.io/screenshots.html">Phase 1 and Phase 2 screenshots</a>
          {" "}shown for Freedoom and its single-player edition were captured in GZDoom.
          {" "}PlayBound captured the multiplayer edition offline in Zandronum 3.2.1 and
          the speedrunning edition from a bundled replay in DSDA-Doom 0.30.2.
          {" "}© 2001–2024 Contributors to the Freedoom project.{" "}
          <a className={link} href="/library-owned/freedoom-COPYING.txt">License and disclaimer</a>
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
        Store artwork comes from the games’ listings on Steam and GOG. The licenses above
        apply only to the screenshots named in each section.
      </p>
    </article>
  );
}
