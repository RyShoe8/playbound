import { editionChoices } from "../../../../../public/library-owned/editionChoices.mjs";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { GameSaves } from "@/components/catalog/GameSaves";
import { SendToPC } from "@/components/launch/SendToPC";
import { getGame } from "@/lib/catalog";
import { hasControls } from "@/lib/controls/types";
import { listPublicEditionsForGame } from "@/lib/editions";
import { launcherManageUrl, launcherOpenFolderUrl, launcherPlayUrl, launcherUninstallUrl } from "@/lib/launcher";
import { modsForGame } from "@/lib/mods";
import { canAccessTesting } from "@/lib/requestIncludesTesting";
import { gamePageSession } from "../session";
import { resolveInitiallyInLibrary } from "../GamePageIslands";

export const metadata = {title:"Manage game", robots:{index:false,follow:false}};

export default async function GameManager({params,searchParams}:{
  params: Promise<{slug:string}>;
  searchParams: Promise<{edition?:string}>;
}) {
  await connection();
  const {slug} = await params;
  const {edition} = await searchParams;
  const root = "/games/" + encodeURIComponent(slug);
  const href = (id:string) => root + "/manage?edition=" + encodeURIComponent(id);
  const session = await gamePageSession();
  if (!session?.user?.id) redirect("/login?callbackUrl="+encodeURIComponent(edition ? href(edition) : root+"/manage"));
  const includeTesting = canAccessTesting(session.user);
  const [game, library] = await Promise.all([getGame(slug,{includeTesting}), resolveInitiallyInLibrary(slug)]);
  if (!game) notFound();
  if (!library.installedEdition) redirect(root);
  const [editions,mods] = await Promise.all([listPublicEditionsForGame(game), modsForGame(slug,{includeTesting})]);
  const installed = library.installedEditions?.length ? library.installedEditions : [library.installedEdition];
  const selected = edition ?? library.installedEdition;
  if (!installed.includes(selected)) redirect(root);
  const active = editions.find(item => item.slug === selected);
  const base = selected === "official" || selected === "__base__" || active?.virtual;
  const name = (id:string) => ["official","__base__"].includes(id) ? "Base game" :
    editions.find(item => item.slug === id)?.name || id;
  const label = name(selected);
  const art = active?.branding?.heroImage || game.coverImage;
  const local = launcherManageUrl(slug,selected);
  const choices = editionChoices(editions, base ? "official" : selected);
  const editionPage = active && !base ? root+"/editions/"+encodeURIComponent(active.slug) : root;
  return <section className="pb-manage" aria-label="Manage game">
    <link rel="stylesheet" href="/library-owned/gameManage.css"/>
    <Link className="gm-back" href={root}>← Game overview</Link>
    <div className="gm-title">
      {art && <img src={art} alt={active?.branding?.heroImage ? `${game.title} — ${active.name} artwork` : `${game.title} cover art`}/>}
      <div><small>Manage game</small><h1>{game.title}</h1><p><b>Installed</b>{label}</p></div>
      <a className="gm-btn gm-play" href={launcherPlayUrl(slug,selected)}>Play</a>
    </div>
    <div className="gm-grid">
      <div className="gm-stack">
        {(choices.length > 0 || installed.length > 1 || mods.length > 0) &&
          <section className="gm-card pb-setup">
            <h2>Your setup</h2>
            <p className="setup-note">Pick the edition Play starts and switch supported add-ons on or off in the launcher. Each computer keeps its own settings.</p>
            {choices.map(choice => <div className="setup-row" key={choice.alternate}>
              <div><strong>{choice.label}</strong><p>{choice.detail}</p>
                <p>{choice.platforms.map(os => os === "macos" ? "macOS" : os[0].toUpperCase()+os.slice(1)).join(" · ")}</p>
              </div>
              <Link className="gm-btn" href={root+"/editions/"+encodeURIComponent(choice.alternate)}>View edition</Link>
            </div>)}
            <div className="gm-actions"><a className="gm-btn" href={local}>Manage setup in launcher</a></div>
          </section>}
        <section className="gm-card">
          <h2>Launch &amp; performance</h2>
          <p>Change how {label} starts, adjust display settings and review performance options on the computer where you play.</p>
          <div className="gm-actions"><a className="gm-btn" href={local}>Open settings in launcher</a></div>
        </section>
        <section className="gm-card">
          {base || active ? <GameSaves key={selected} game={game} edition={active}/> :
            <a href={local}>Check saves for {label} in the launcher</a>}
        </section>
      </div>
      <div className="gm-stack">
        {installed.length>1 && <section className="gm-card"><h2>Installed editions</h2>
          <div className="gm-list">{installed.map(id=>
            <Link key={id} href={href(id)} className="gm-btn" aria-current={selected===id}>{name(id)}</Link>
          )}</div>
        </section>}
        <section className="gm-card"><h2>Installation</h2>
          <p>PlayBound last saw this edition on a linked computer. Local actions open the launcher on this device.</p>
          <div className="gm-actions">
            {base && installed.length === 1 && <a className="gm-btn" href={launcherOpenFolderUrl(slug)}>Open folder</a>}
            <SendToPC install={!game.browserPlayable && active?.installMethod !== "browser"} key={selected} target={{gameSlug:slug,editionSlug:base ? undefined : selected}} title={game.title+" · "+label}/>
          </div>
        </section>
        <section className="gm-card"><h2>Game tools</h2><div className="gm-list">
          {hasControls(game.controls) && <Link className="gm-btn" href={root+"?tab=controls"}>Controls</Link>}
          {editions.some(e=>!e.virtual && e.slug!=="official") && <Link className="gm-btn" href={root+"?tab=editions"}>Browse editions</Link>}
          {mods.length>0 && <Link className="gm-btn" href={root+"?tab=mods"}>Manage mods</Link>}
          <Link className="gm-btn" href={editionPage+"?tab=install"}>Installation guide</Link>
          <Link className="gm-btn" href={editionPage+"?tab=achievements"}>Achievements</Link>
          <Link className="gm-btn" href={editionPage+"?tab=guides"}>Guides</Link>
        </div></section>
        <details className="gm-remove" key={selected}><summary>Uninstall from this device</summary>
          <p>Check your saves before removing {label}. Confirm removal in the launcher.</p>
          <a className="gm-btn" href={launcherUninstallUrl(slug,selected)}>Uninstall</a>
        </details>
      </div>
    </div>
  </section>;
}
