import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import LibraryPage from "./page";

const sources = vi.hoisted(() => vi.fn());
vi.mock("@/lib/library/ownedSources", () => ({ ownedSources: sources }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({"user-agent":"Windows NT 10.0"}) }));
vi.mock("next-auth/next", () => ({ getServerSession: async () => ({user:{id:"fixture"}}) }));
vi.mock("@/lib/auth", () => ({authOptions:{}}));
vi.mock("@/lib/db", () => ({default: async () => {}}));
vi.mock("@/lib/multiPass/store", () => ({membership: async () => ({active:false})}));
vi.mock("@/lib/multiPass/access", () => ({exclusiveLibrary: async () => []}));
vi.mock("@/lib/preview", () => ({inPreview:()=>true}));
vi.mock("@/lib/requestIncludesTesting", () => ({canAccessTesting:()=>false}));
vi.mock("@/lib/mods", () => ({listMods: async () => []}));
vi.mock("@/lib/editions", () => ({listEditionsForGames:async()=>new Map()}));
vi.mock("@/lib/editionRedirects", () => ({editionPagePath:()=>"/"}));
vi.mock("@/lib/launcher", () => ({isLauncherInstallable:()=>true}));
vi.mock("@/lib/models/LibraryEntry", () => ({default:{find:()=>({sort:()=>({lean:async()=>[
  {gameSlug:"local",source:"launcher",installed:true,platform:"desktop"},
  {gameSlug:"wishlist",saved:true,installed:false,platform:"desktop"}
]})})}}));
vi.mock("@/lib/models/LibraryModEntry", () => ({default:{find:()=>({sort:()=>({lean:async()=>[]})})}}));
vi.mock("@/lib/models/ImportedDeviceLibrary", () => ({default:{find:()=>({select:()=>({lean:async()=>[
  {games:[{slug:"custom-gog-22",title:"Scanned copy"}]}
]})})}}));
vi.mock("@/lib/catalog", () => {
  const games=[{slug:"local",steamAppId:"11",title:"Local game",genres:[]},{slug:"wishlist",title:"Wishlist",genres:[]}];
  return { gamesFor:async(slugs:string[])=>games.filter(g=>slugs.includes(g.slug)),listGames:async()=>games };
});
vi.mock("@/components/OwnedStoreLibraryPanel", () => ({OwnedStoreImportButton:()=><button>Import stores</button>}));
vi.mock("@/components/AddGameButton", () => ({AddGameButton:()=>null}));
vi.mock("@/components/ui/bits", () => ({EmptyHint:()=>null}));
vi.mock("@/components/LibraryGrid", () => ({
  LibraryGrid:({games,orphans}:{games:{title:string}[];orphans:{title:string}[]})=>
    <div>{[...games,...orphans].map(g=>g.title).join("|")}</div>,
}));

const render=async(view:string)=>renderToStaticMarkup(await LibraryPage({searchParams:Promise.resolve({view})}));

it("counts uninstalled store games once across storefronts, separately from installs and saved links",async()=>{
  sources.mockResolvedValue({libraries:[
    {source:"steam-profile",games:[{store:"Steam",id:"11",title:"Local game"},{store:"Steam",id:"12",title:"Never played",catalogSlug:"never-played"}]},
    {source:"galaxy",games:[{store:"GOG",id:"22",title:"Scanned copy"},{store:"GOG",id:"24",title:"Never played",catalogSlug:"never-played"}]},
    {source:"heroic-epic",games:[{store:"Epic",id:"33",title:"Epic exclusive"}]},
    {source:"playnite",games:[{store:"Xbox",id:"44",title:"Xbox exclusive"}]},
  ]});
  const installed=await render("");
  expect(installed).toContain("2 games · 0 editions · 0 mods installed");
  expect(installed).not.toContain("Never played");
  expect(sources).not.toHaveBeenCalled();
  const owned=await render("owned");
  expect(owned).toContain("5 games owned · 2 installed across devices · 3 not installed");
  expect(owned.match(/Never played/g)).toHaveLength(1);
  expect(owned).toContain("Steam</strong> · 2 imported");
  expect(owned).toContain("GOG</strong> · 2 imported");
  for (const title of ["Local game","Scanned copy","Epic exclusive","Xbox exclusive"]) expect(owned).toContain(title);
  expect(owned).not.toContain("Wishlist");
  expect(owned).toContain("Saved &amp; included (1)");
});

it("explains why the two totals match when no store has been imported",async()=>{
  sources.mockResolvedValue({libraries:[]});
  const page=await render("owned");
  expect(page).toContain("No store libraries synced yet");
  expect(page).toContain("0 games owned");
  expect(page).not.toContain("Scanned copy");
  expect(page).toContain("GOG</strong> · 1 installed only");
  expect(page).not.toContain("GOG</strong> · 1 imported");
});
