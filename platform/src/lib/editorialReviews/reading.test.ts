import {it,expect} from "vitest";
import {reviewReading} from "./reading";

it("uses source-specific notes, preserving other reviews from that publication",()=>{
  const game = reviewReading("http://www.ign.com/articles/2002/09/16/battlefield-1942","IGN","SEO");
  expect(game.summary).toContain("multiplayer");
  expect(game.excerptSource).toContain("metacritic.com");
  expect(game.snippet).toBeNull();
  const other=reviewReading("https://www.ign.com/articles/battlefield-2","IGN","Another game");
  expect(other.summary).toBeUndefined();
  expect(other.snippet).toBe("Another game");
});
it("keeps a useful link when the only copy is boilerplate",()=>{
  const url="https://example.org/example";
  expect(reviewReading(url,"A Game Outlet","Page 1 at Example")).toMatchObject({url,snippet:null,mark:"AGO"});
});
