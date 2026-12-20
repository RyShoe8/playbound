import { readFileSync } from "node:fs";
import { z } from "zod";
import { SITE_URL } from "../src/lib/site";

const templates = {
  editions: [
    "Which edition of {game} should a new player choose, and why?",
    "What changes between the original {game} and its other editions?",
    "Which versions of {game} require original game files?",
    "Which edition of {game} should I choose for multiplayer?",
    "What trade-offs come with the different ways to install {game}?",
  ],
  compatibility: [
    "Can I run {game} on Linux, and what software is required?",
    "Which versions of {game} work on macOS?",
    "What are the minimum PC requirements for {game}?",
    "Does {game} support a controller natively or through a profile?",
    "Can I play {game} on Windows 11, and what has actually been tested?",
  ],
  saves: [
    "Where does {game} store saves on Windows?",
    "How do I back up {game} before updating?",
    "Can I move {game} saves between editions?",
    "Which {game} files are included in cloud saves?",
    "How can I restore a {game} save safely?",
  ],
  fixes: [
    "What should I check if {game} fails to start?",
    "Does {game} need a graphics wrapper on a modern PC?",
    "How do I troubleshoot a black screen in {game}?",
    "Which compatibility fixes does the launcher apply to {game}?",
    "How can I undo a compatibility change in {game}?",
  ],
  multiplayer: [
    "How do I play {game} with friends over the internet?",
    "Does the host of {game} need to forward ports?",
    "Does everyone need their own copy of {game} for multiplayer?",
    "How do I join a public server in {game}?",
    "What is the player limit for {game} and which modes does it apply to?",
  ],
  mods: [
    "Which mods work with my edition of {game}?",
    "Which game version does {mod} require for {game}?",
    "What dependencies and load order does {mod} need in {game}?",
    "Can I use {mod} in a multiplayer session of {game}?",
    "How can I remove {mod} from {game} without losing saves?",
  ],
};
const word = z.string().trim().min(1);
const settings = z.object({ product: word, language: word, location: word, mode: word, date: z.iso.date() }).strict();
const answers = z.object({ settings, responses: z.array(z.object({
  id: word, prompt: word, eligible: z.boolean(), claim: word, accurate: z.boolean(),
  citations: z.array(z.object({ url: z.url(), supportsClaim: z.boolean() }).strict()),
  competingSources: z.array(z.url()), notes: z.string(),
}).strict()).length(30) }).strict();
const read = (file: string) => JSON.parse(readFileSync(file, "utf8"));
const [subjects, run] = process.argv.slice(2);
const picks = z.record(word, z.array(z.object({ game: word, mod: word.optional() })).length(5)).parse(read(subjects));
const responses = Object.entries(templates).flatMap(([topic, list]) => list.map((text,i) => {
  const pick = picks[topic]?.[i];
  if (!pick || (text.includes("{mod}") && !pick.mod)) throw new Error("Missing subject for " + topic);
  return { id: topic + "-" + (i+1), prompt: text.replaceAll("{game}", pick.game).replaceAll("{mod}", pick.mod ?? ""),
    eligible: null, claim: "", accurate: null, citations: [], competingSources: [], notes: "" };
}));
if (!run) {
  console.log(JSON.stringify({ settings: { product:"", language:"", location:"", mode:"", date:"" }, responses }, null, 2));
} else {
  const data = answers.parse(read(run));
  if (data.responses.some((r,i) => r.id !== responses[i].id || r.prompt !== responses[i].prompt)) throw new Error("Prompt drift");
  function score(group: typeof data.responses) {
    const eligible = group.filter(r => r.eligible);
    const attributed = eligible.filter(r => r.accurate && r.citations.some(c => {
      const url = new URL(c.url);
      return url.origin === new URL(SITE_URL).origin && url.pathname !== "/" && c.supportsClaim;
    })).length;
    return { eligible: eligible.length, attributed, rate: eligible.length ? attributed / eligible.length : null,
      inaccurate: eligible.filter(r => !r.accurate).length };
  }
  console.log(JSON.stringify({ settings: data.settings, overall: score(data.responses), topics: Object.fromEntries(
    Object.keys(templates).map(t => [t, score(data.responses.filter(r => r.id.startsWith(t+"-")))])) }, null, 2));
}
