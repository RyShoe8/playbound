import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { HostingCatalogs } from "./HostingCatalogs";
import { PanelTour } from "./PanelTour";
import { PackageScope } from "./PackageScope";

vi.mock("@/components/GameArt", () => ({ GameArt: () => null }));

it("renders the entire rental and party lists separately with every package", () => {
  const games = Array.from({length:54}, (_,i)=>({
    gameSlug:"rental-"+i,title:"Rental "+i,editions:["classic"],hasBase:false,
    options:[{name:"Classic",slug:"classic",min:i===53?10:2,max:10}]
  }));
  const partyGames = Array.from({length:173},(_,i)=>({
    slug:"party-"+i,title:"Party title "+i,editions:["Remix"],
    art:{from:"#123456",to:"#654321",icon:"Gamepad2" as const}
  }));
  const html=renderToStaticMarkup(<PackageScope><HostingCatalogs games={games} art={{}} plan="Basic"
    partyGames={partyGames} boost={{enabled:true,seats:4}} packages={[{slots:4,priceCents:800},{slots:12,priceCents:2100}]} /></PackageScope>);
  const [servers,parties]=html.split('id="party-games"');
  expect(servers).toContain("Rental 53");
  expect(servers).toContain("53 games");
  expect(servers).toContain("54 games");
  expect(servers).not.toContain("Base game");
  expect(servers).not.toContain("Party title");
  expect(parties).toContain("Party title 172");
  expect(parties).toContain("Bring your Crew");
  expect(parties).toContain("/crew.svg");
  expect(parties).toContain("4 extra slots");
  expect(parties).not.toContain("Rental 53");
});
it("labels the interactive example and presents each management view",()=>{
  const html=renderToStaticMarkup(<PanelTour/>);
  for (const text of ["Sample data","Players","Maps","Backups","Console"]) expect(html).toContain(text);
});
