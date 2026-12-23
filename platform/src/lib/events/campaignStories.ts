import type { Campaign } from "./campaign";
import stages from "../../../game-host/campaignCoop.json";

type Scene = {
  title: string;
  story: string;
  steps: [string, string, string];
  tip: string;
};

const dispatches = {
  mindustry: {
    sender: "Relay 7",
    scenes: [
      {
        title: "Five knocks",
        story: "Somebody is tapping on the other end of a buried copper line. Five knocks, a pause, then five more. We dug down to the cable at Fork. It runs straight under the core.",
        steps: ["Check both approaches to the core. Split the crew between mining and defense.",
          "Route copper from drills into a pair of Duos. Check that the turrets actually load.",
          "Watch the thinner side after each wave. Patch gaps before you extend the line."],
        tip: "A conveyor full of copper is a nice straight arrow pointing at your weak spot. Give the exposed corners a wall."
      },
      {
        title: "The long way round",
        story: "The line doubles back on itself six times under Maze. At every bend there’s a junction box with a little brass number. The last one has a handle on the inside.",
        steps: ["Trace the route to the core before placing turrets. Mark two bends where their ranges can overlap.",
          "Feed the back line independently so a breach at the first corner leaves you somewhere to fight.",
          "Check ammunition at the far end of each belt between waves. Repair the inner line first."],
        tip: "An extra drill helps more than an extra gun if the last turret on the belt is always empty."
      },
      {
        title: "Answer the door",
        story: "Fortress was built over a shelter. The people below wired the door to the nearest working core. They’ve been listening to us dig for three days. This morning they started counting down.",
        steps: ["Find the shortest route to the core. Put a fallback line across it while the rest of the crew sets up drills.",
          "Cover the feed belts with walls and leave room to replace broken sections.",
          "Call out a dry turret as soon as you see one. Keep someone on repairs through the last wave."],
        tip: "If the front collapses, rebuild from the core outward. You can lose a lot of expensive machinery and still clear the stage."
      }
    ],
    ending: ["The hatch opened. The first person up handed us a dented wrench. Five little marks on the handle.", "The signal faded. Then, very faintly, five knocks came back up the line."]
  },
  factorio: {
    sender: "Freight office",
    scenes: [
      {
        title: "Return postage",
        story: "A supply capsule just punched a hole through the roof of the freight office. Inside was a packing slip for a hundred green circuits and a photograph of this building with the roof still on it.",
        steps: ["Smelt copper and iron on separate lines. Set aside a few plates for your first machines.",
          "Turn copper plates into cable close to the circuit assembler. Feed iron plates in from the other side.",
          "Give the finished circuits somewhere to go. Check the production count before you tear anything down."],
        tip: "Try feeding cable straight from one assembler into the next. It saves an awful lot of belt space."
      },
      {
        title: "The night shift",
        story: "There’s a light on in the lab across the tracks. The place has been empty for years, but every few minutes a printer spits out a request for another red flask. Somebody’s still doing research.",
        steps: ["Start a fresh iron and copper supply. Give the gear machine first pick of the iron.",
          "Feed gears and copper plates to an assembler making automation science packs.",
          "Keep the output clear and check the iron line whenever the gears run out."],
        tip: "The count tracks production. You can put those packs to work in a lab as soon as they come off the line."
      },
      {
        title: "One roof, express",
        story: "We found the research proposal. It’s a launch rail that can send a package back three days. The lab wants a hundred and fifty steel plates. We’ve asked them to aim a little to the left this time.",
        steps: ["Research steel processing and get a steady supply of iron plates moving.",
          "Feed the plates into a second row of furnaces. Keep fuel coming to both rows.",
          "Leave room for output and check steel production. Add iron smelting first if the second row sits idle."],
        tip: "Save a little iron for repairs. A hungry steel line will happily swallow the whole factory’s supply."
      }
    ],
    ending: ["The capsule landed neatly on the loading dock. The freight office roof is intact. We’re keeping the old photograph just in case.", "The freight office has ordered a tarpaulin. The printer is still running."]
  },
  valorant: {
    sender: "The night desk",
    scenes: [
      {
        title: "A minute early",
        story: "The desk got a recording of the opening round on Ascent. You can hear the buys, the footsteps and somebody dropping a rifle. The match hasn’t started yet. Let’s see how much the tape gets right.",
        steps: ["Set up a Standard custom game on Ascent. Match the listed teams before starting.",
          "Agree who calls the first move through mid and who watches the route behind you.",
          "Play the match to its final result. Keep the same five players together for the next map."],
        tip: "When a door closes, call which side you’re on. Your teammate on the other side just lost a sightline."
      },
      {
        title: "A sound in transit",
        story: "The next recording is from Bind. A teleporter goes off twice. In the gap between the two sounds, somebody at the night desk can be heard asking for a rewind.",
        steps: ["Load Bind in a Standard custom game with the same teams.",
          "Pick a teammate to watch the other site before rotating on a teleporter sound.",
          "Call the last confirmed position of the spike. Finish the match with the assigned roster."],
        tip: "Tell the team what you actually saw. Hearing a teleporter and seeing the spike go through it are two very different calls."
      },
      {
        title: "Leave the tape running",
        story: "Three reels turned up at Haven, marked A, B and C. Two are blank. On the third you can hear ten people arguing over who gets to keep the tape. We’ve put a fresh reel in the machine.",
        steps: ["Set Haven as the final Standard custom map. Double-check both five-player teams.",
          "Assign the first call at each site. Decide who covers the gap when a teammate rotates.",
          "Keep the comms clear for the spike call and play through the final round."],
        tip: "Start your call with the site letter. On Haven, even a perfect description of a doorway can send four people the wrong way."
      }
    ],
    ending: ["The final reel came back blank except for one sound. Somebody at the night desk was applauding.", "The desk filed the tapes under tomorrow’s date. There’s a second set of headphones on the hook."]
  }
} satisfies Record<string, { sender: string; scenes: Scene[]; ending: [string,string] }>;

export function valorantBriefing(name:string) {
  return "Create a Standard custom game on "+name+". Use the listed teams and play out the match.";
}

function storyGame(c: Campaign) {
  const game = c.gameSlug;
  if ((game === "mindustry" || game === "factorio" || game === "valorant") &&
      c.template.key === "series-" + game && c.template.version === 1 && c.chapters.length === 3) return game;
}

export function seriesBriefing(c: Campaign, viewer?: string|null) {
  const game = storyGame(c);
  const i = c.next;
  const chapter = c.chapters[i];
  if (!game || !chapter) return;
  const {sender,scenes} = dispatches[game];
  const scene = scenes[i];
  const me = c.players.find(p => !p.bot && p.id === viewer);
  const teammates = c.players.filter(p => !p.bot && p !== me && p.team === me?.team);
  const partner = teammates.length ? teammates[i % teammates.length] : undefined;
  const opponent = c.players.find(p => !p.bot && me && me.team !== p.team);
  const previous = c.chapters[i-1];
  const winner = previous?.evidence?.winner;
  const result = !previous?.evidence ? "" : game === "valorant"
    ? previous.name + (winner ? " went to " + winner + "." : " ended in a draw.")
    : "The crew " + (winner ? "cleared " : "missed ") + previous.name + ".";
  const contact = !partner ? "" : game === "valorant"
    ? "Pair up with " + partner.name + " for the opening pick. " + (opponent ? "Watch for " + opponent.name + " on the other side." : "")
    : game === "mindustry" ? "Check the ammunition line with " + partner.name + " before the next wave."
    : "Walk the production line with " + partner.name + " before you switch it on.";
  const goal = game === "valorant" ? valorantBriefing(chapter.name) : stages[game][i].briefing;
  return {
    title: scene.title, chapter: i+1, art: game, sender, recipient: me?.name ?? (game === "valorant" ? "Both teams" : "Crew"),
    lead: [result,contact].filter(Boolean).join(" "), story: scene.story, voice: undefined,
    note: chapter.briefing !== goal && (chapter.edit || chapter.briefing !== chapter.name) ? chapter.briefing : undefined,
    orders: [{ team: me?.team ?? (game === "valorant" ? "Both teams" : "Crew"),
      role: chapter.name, goal, steps: scene.steps, tip: scene.tip }],
    rule: game === "valorant" ? "Each match win counts once. Play all three maps with your linked accounts."
      : game === "mindustry" ? "Use /pb followed by your own code. Keep the code private. Everyone shares the result when the core falls or the crew survives the target wave."
      : "Use your registered Factorio name. Each stage starts fresh and counts production across the whole crew."
  };
}

export function seriesEnding(c: Campaign, viewer?: string|null) {
  const game = storyGame(c);
  if (!game || c.next !== c.chapters.length || !c.chapters.every(ch => ch.evidence)) return;
  const me = c.players.find(p => !p.bot && p.id === viewer);
  const won = c.chapters.at(-1)?.evidence?.winner;
  const ending = dispatches[game].ending[won ? 0 : 1];
  return (me ? me.name + ", here’s the last message. " : "") + ending;
}
