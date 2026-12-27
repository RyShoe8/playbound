import {renderToStaticMarkup} from "react-dom/server";
import {expect, it, vi} from "vitest";
import GameManager from "./page";
import {gamePageSession} from "../session";

vi.mock("next/server", () => ({connection:async()=>{}}));
vi.mock("next/navigation", () => ({redirect:(url:string)=>{throw new Error("redirect "+url)}}));
vi.mock("../session", () => ({gamePageSession:vi.fn(async()=>({user:{id:"viewer"}}))}));
vi.mock("../GamePageIslands", () => ({resolveInitiallyInLibrary:async()=>({
  installedEdition:"official", installedEditions:["official","classic"]
})}));
vi.mock("@/lib/catalog", () => ({getGame:async()=>({slug:"sample",title:"Sample"})}));
vi.mock("@/lib/requestIncludesTesting",()=>({canAccessTesting:()=>false}));
vi.mock("@/lib/editions",()=>({listPublicEditionsForGame:async()=>[{slug:"classic",name:"Classic"}]}));
vi.mock("@/lib/mods",()=>({modsForGame:async()=>[]}));
vi.mock("@/components/catalog/GameSaves",()=>({GameSaves:({edition}:{edition?:{name:string}})=><span>{edition?.name} saves</span>}));
vi.mock("@/lib/preview",()=>({inPreview:()=>true}));
const render = async (edition?: string) => renderToStaticMarkup(await GameManager({
  params: Promise.resolve({slug:"sample"}),searchParams:Promise.resolve({edition})
}));

it("scopes settings, saves, play and uninstall to the chosen installed edition",async()=>{
  const page = await render("classic");
  for (const action of ["manage","play","uninstall"]) expect(page).toContain("playbound://"+action+"/sample?edition=classic");
  expect(page).toContain("Classic saves");
  expect(page).toContain("Install on device");
  expect(page).not.toContain("playbound://open-folder/");
  expect(page).not.toContain("View library");
  expect(page).not.toContain("Manage mods");
  expect(await render()).toContain("playbound://manage/sample?edition=official");
});
it("never falls through to a different installation",async()=>{
  await expect(render("missing")).rejects.toThrow("redirect /games/sample");
});
it("requires sign-in before reading personal settings",async()=>{
  vi.mocked(gamePageSession).mockResolvedValueOnce(null);
  await expect(render("classic")).rejects.toThrow("redirect /login?callbackUrl=");
});
