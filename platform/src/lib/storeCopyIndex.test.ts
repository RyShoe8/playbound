import { describe,it,expect } from "vitest";
import { connectedStoreIndex } from "./ownedStoreGames";

describe("cross-store product identity",()=>{
  it("uses product IDs and installation aliases even when a title changes",()=>{
    const match=connectedStoreIndex([{slug:"portal",steamAppId:400,sources:["custom-gog-2"]}]);
    expect(match({id:"400",store:"Steam",title:"Portal (2007)"})).toBe("portal");
    expect(match({id:"2",store:"GOG",title:"Retitled"})).toBe("portal");
    expect(match({id:"3",store:"GOG",title:"Portal"})).toBe("custom-gog-3");
  });
  it("recognizes the two Epic manifest formats without accepting mismatched artifacts",()=>{
    const game={store:"Epic",id:"AppName",epicArtifact:"namespace:item:AppName",title:"Game"};
    for(const slug of ["custom-epic-appname","custom-epic-item"]){
      const match=connectedStoreIndex([{slug}]);
      expect(match(game)).toBe(slug);
      expect(match({...game,id:"unrelated"})).toBe("custom-epic-unrelated");
    }
  });
  it("joins catalog releases across stores and keeps title collisions separate",()=>{
    const match=connectedStoreIndex([]);
    const steam={store:"Steam",id:"1",title:"Puzzle",catalogSlug:"puzzle"};
    expect(match(steam)).toBe("custom-steam-1");
    expect(match({...steam,store:"GOG",id:"2",title:"Localized"})).toBe("custom-steam-1");
    expect(match({...steam,store:"Epic",catalogSlug:"puzzle-deluxe"})).toBe("custom-epic-1");
    expect(match({...steam,id:"3",catalogSlug:undefined})).toBe("custom-steam-3");
  });
});
