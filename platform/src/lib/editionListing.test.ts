import { describe, it, expect } from "vitest";
import { games } from "./data/games";
import type { Edition } from "./editionTypes";
import { toEditionListing } from "./editionListing";
describe("edition browse listing", () => {
 const game = games[0];
 const edition = {slug:"community",name:"Community Build",status:"active",visibility:"public",virtual:false,branding:{heroImage:"/edition.jpg"},platforms:["Linux"],features:["Co-op"],tags:[],installMethod:"official_download",installConfig:{official_download:{sizeMB:123}}} as Edition;
 it("preserves the edition URL, artwork and compatibility", () => {
  const [row]=toEditionListing(game,[edition]);
  expect(row.slug).toBe(game.slug+"/editions/community");
  expect(row.parentGameSlug).toBe(game.slug);
  expect(row.title).toBe("Community Build");
  expect(row.platforms).toEqual(["Linux"]);
  expect(row.coverImage).toBe("/edition.jpg");
  expect(row.sizeMB).toBe(123);
 });
 it("does not present hidden, archived or synthesized base games as editions", () => {
  expect(toEditionListing(game,[{...edition,virtual:true},{...edition,visibility:"private"},{...edition,status:"archived"}] as Edition[])).toEqual([]);
 });
});
