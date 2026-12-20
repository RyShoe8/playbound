import test from "node:test";
import assert from "node:assert/strict";
import { rankGames } from "../../platform/public/library-owned/gameSearch.mjs";

function find(query, ...titles) {
  return rankGames(titles.map(title => ({title})),query).map(game => game.title);
}

test("search handles punctuation, spacing, international titles and trademarks", () => {
  for (const [q, title] of [
    ["megaman", "Mega Man Unlimited"], ["0ad","0 A.D."], ["pokemon","Pokémon™"],
    ["counter strike","Counter-Strike: Source"], ["fear","F.E.A.R. Platinum"],
    ["星の","星の旅"], ["jedi knight 2","Star Wars™: Jedi Knight™ II"],
  ]) assert.deepEqual(find(q,title),[title]);
});

test("title and alias results outrank descriptions and match on both clients", () => {
  const games = [{title:"A",description:"This is about portal."}, {title:"Portal 2"},
    {title:"Z",searchAliases:["Portal"]}, {title:"Portal"}];
  assert.deepEqual(rankGames(games,"portal").map(g => g.title), ["Portal","Z","Portal 2","A"]);
  assert.equal(games[0].title, "A");
  assert.deepEqual(rankGames([{title:"World of Warcraft", aliases:["WoW"]}],"wow").length,1);
  assert.deepEqual(rankGames(games,"portal",{titlesOnly:true}).map(g=>g.title),["Portal","Z","Portal 2"]);
});

test("initials can include a series number, subtitle or expansion", () => {
  for (const [q, title] of [
    ["jk2","Star Wars™: Jedi Knight™ II"], ["arma cwa","ARMA: Cold War Assault Remastered"],
    ["gta5","Grand Theft Auto V"], ["aoe2","Age of Empires II"], ["cs2","Counter-Strike 2"],
  ]) assert.deepEqual(find(q,title),[title]);
});

test("a typo may change a long word, never a requested sequel number", () => {
  for (const q of ["quake 2","quake ii","qukae 2","quaake 2","quoke 2"]) {
    assert.deepEqual(find(q,"Quake III","Quake II Enhanced","Quake 20","Quake"),["Quake II Enhanced"]);
  }
  assert.deepEqual(find("morrownd","Morrowind"),["Morrowind"]);
  assert.deepEqual(find("cat","Car"),[]);
});

test("game title and genre or feature can be combined without matching sports as RTS", () => {
  const game = {title:"Dune Legacy", genres:["RTS"],features:["Online Co-op"]};
  const other = {title:"Ball", genres:["Sports"]};
  for (const q of ["rts","dune rts","co-op dune","legacy dune"]) {
    assert.deepEqual(rankGames([other, game], q), [game]);
  }
  assert.deepEqual(rankGames([other],"rts"),[]);
  assert.deepEqual(rankGames([game],"!!!"),[]);
});
