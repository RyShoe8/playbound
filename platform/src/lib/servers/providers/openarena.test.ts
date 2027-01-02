import { expect, it } from "vitest";
import { parseUrbanTerrorXml } from "./openarena";

const server = (port: number, players: string, rules: string) =>
  `<server type="Q3S" address="198.51.100.7:${port}" status="UP"><name>Casa</name><map>ut4_casa</map>` +
  `<numplayers>${players}</numplayers><maxplayers>16</maxplayers><rules>${rules}</rules></server>`;
const rule = (name: string, value: string) => `<rule name="${name}">${value}</rule>`;
const ut = rule("game", "q3ut4");
const list = (body: string) => `<?xml version="1.0"?><qstat><server type="URBANTERROR" address="master.urbanterror.info" status="UP" servers="4"></server>${body}</qstat>`;

it("takes bots out of Urban Terror populations and never guesses a missing bot count", () => {
  const rows = parseUrbanTerrorXml(list(
    server(1, "12", ut + rule("bots", "12")) + server(2, "10", ut + rule("bots", "6") + rule("g_needpass", "1")) +
    server(3, "7", ut) + server(4, "7", rule("game", "excessiveplus") + rule("bots", "0"))));
  expect(rows.map(r => [r.port, r.players, r.bots, r.protected])).toEqual([
    [2, 4, 6, true], [1, 0, 12, false], [3, null, null, false]]);
});

it("treats the master's empty refresh page as unavailable, not as nobody playing", () => {
  expect(() => parseUrbanTerrorXml(list(""))).toThrow("unavailable");
});
