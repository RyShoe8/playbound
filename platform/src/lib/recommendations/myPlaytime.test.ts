import { expect, it } from "vitest";
import { myPlaytime } from "./myPlaytime";

it("keeps other players' hours private and separates real editions from base aliases", () => {
  const row = (id: string, edition: string, mins: number) => ({_id:{id,edition},ms:mins*60000});
  const stats = [row("friend","tes3mp",240), row("me","tes3mp",90), row("me","__base__",59),
    row("me","official",1), row("me","openmw",0.5), row("me","retired",0)];
  expect(myPlaytime(stats,null)).toEqual([]);
  expect(myPlaytime(stats,"me")).toEqual([
    {edition:"tes3mp",label:"1h 30m played"},
    {edition:"official",label:"1h played"},
    {edition:"openmw",label:"<1m played"},
  ]);
});
