import { hasOperation,operationMission,operationEnding } from "./campaignOperations";
import type { Campaign } from "./campaign";
import {trialInfo,trialStory,trialEnding} from "../../../public/library-owned/campaignTrials.mjs";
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
        story: "Five knocks came up the copper line just before the drills started. We shut everything down and tapped five back. Whoever’s down there answered so fast the whole crew heard it through the floor of the core.\n\nFork has two approaches and just enough time to get copper moving before the first wave. Split the crew. One pair can feed the Duos while the rest cover the exposed bends in the belt. Check the far turret by hand. Its loader has a habit of rattling away on an empty chamber.\n\nKeep the core alive through wave five. Relay 7 will leave the line open between attacks in case our new neighbors have more to say.",
        steps: ["Check both approaches to the core. Split the crew between mining and defense.",
          "Route copper from drills into a pair of Duos. Check that the turrets actually load.",
          "Watch the thinner side after each wave. Patch gaps before you extend the line."],
        tip: "A conveyor full of copper is a nice straight arrow pointing at your weak spot. Give the exposed corners a wall."
      },
      {
        title: "The long way round",
        story: "The buried cable doubles back six times under Maze. At every bend there’s a brass junction box with a number scratched into the lid. We cleaned the grit off the last one and found a handle on the inside. Someone down there has been trying to get out.\n\nYou’ve got ten waves to hold. Pick two bends where the turrets can cover each other and run a separate copper feed to the inner line. When the first corner gives way, the crew doing repairs will need somewhere safe to stand.\n\nListen between waves. The knocks are getting louder as we get closer to the core.",
        steps: ["Trace the route to the core before placing turrets. Mark two bends where their ranges can overlap.",
          "Feed the back line independently so a breach at the first corner leaves you somewhere to fight.",
          "Check ammunition at the far end of each belt between waves. Repair the inner line first."],
        tip: "An extra drill helps more than an extra gun if the last turret on the belt is always empty."
      },
      {
        title: "Answer the door",
        story: "There’s a shelter under Fortress. We got a voice on the wire this morning, very faint, asking if we could keep the lights on for another fifteen waves. The hatch motor draws its power from our core. Every time the current drops, the hatch slides shut again.\n\nPut a fallback line across the shortest approach before you spend the rest of the copper up front. Keep a repair lane beside the belts and give one person the job of watching the last loader on each run. A silent turret is the first warning you’ll get.\n\nSurvive the fifteenth wave with the core intact. I promised the voice on the wire we’d be here when the door opens.",
        steps: ["Find the shortest route to the core. Put a fallback line across it while the rest of the crew sets up drills.",
          "Cover the feed belts with walls and leave room to replace broken sections.",
          "Call out a dry turret as soon as you see one. Keep someone on repairs through the last wave."],
        tip: "If the front collapses, rebuild from the core outward. You can lose a lot of expensive machinery and still clear the mission."
      }
    ],
    ending: ["The hatch opened. The first person up handed us a dented wrench. Five little marks on the handle.", "The signal faded. Then, very faintly, five knocks came back up the line."]
  },
  factorio: {
    sender: "Freight office",
    scenes: [
      {
        title: "Return postage",
        story: "At 08:12 a supply capsule came through the freight office roof and landed in the outgoing mail. It contained an order for a hundred green circuits and a photograph of this office taken from above. In the photograph we still have a roof.\n\nThe crew starts on a fresh site at Copper line. Get iron and copper smelting side by side, then put the cable machine close enough to hand its output straight to the circuit assembler. Leave space for a chest. We’ve had quite enough deliveries on the floor.\n\nMake 100 electronic circuits between you. Freight will take care of the consignment as soon as we locate the dispatch desk.",
        steps: ["Smelt copper and iron on separate lines. Set aside a few plates for your first machines.",
          "Turn copper plates into cable close to the circuit assembler. Feed iron plates in from the other side.",
          "Give the finished circuits somewhere to go. Check the production count before you tear anything down."],
        tip: "Try feeding cable straight from one assembler into the next. It saves an awful lot of belt space."
      },
      {
        title: "The night shift",
        story: "The abandoned lab across the tracks has switched its lights on. Every few minutes its printer asks for another red flask. I went over to unplug it and found the cable neatly coiled on a shelf. We’ve decided to fill the order.\n\nBuild a fresh line for 100 automation science packs. Someone needs to keep the gears turning while the rest of the crew brings copper plates to the assembler. If the belt stalls, check which machine is helping itself to the iron upstream.\n\nThe office counts each pack as it comes off the line. Send them straight to the lab if you like. We’d quite like to know what we’re funding.",
        steps: ["Start a fresh iron and copper supply. Give the gear machine first pick of the iron.",
          "Feed gears and copper plates to an assembler making automation science packs.",
          "Keep the output clear and check the iron line whenever the gears run out."],
        tip: "The count tracks production. You can put those packs to work in a lab as soon as they come off the line."
      },
      {
        title: "One roof, express",
        story: "The lab has sent over the plans. It’s a launch rail that can deliver a parcel three days before you post it. At the back of the file is a requisition for 150 steel plates and a diagram of our roof with a dotted line through it.\n\nStart a new foundry and research steel processing. Give the iron furnaces plenty of room. The second row will eat five iron plates for every steel plate it turns out, and both rows need fuel. Split the inspections between the crew before you light the lot.\n\nProduce 150 steel plates together. I’ve moved the aiming mark six feet to the left and sent the correction by regular post.",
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
        story: "The night desk just got a recording of your opening round on Ascent. We can hear the buys, a call for mid and a rifle hitting the tiles. According to the clock on the recorder, you’re still a minute away from loading in.\n\nGet all ten linked players into the Standard custom lobby and check the two lineups. Give one teammate the first call through mid and another the job of catching a late flank. When a door comes down, tell the team whose sightline it cut.\n\nPlay Ascent to the final score. We’ll run the tape back afterward and find out who dropped that rifle.",
        steps: ["Set up a Standard custom game on Ascent. Match the listed teams before starting.",
          "Agree who calls the first move through mid and who watches the route behind you.",
          "Play the match to its final result. Keep the same five players together for the next match."],
        tip: "When a door closes, call which side you’re on. Your teammate on the other side just lost a sightline."
      },
      {
        title: "A sound in transit",
        story: "The Bind tape is nine seconds long. A teleporter fires, a voice calls for everyone to rotate, then the teleporter fires again. The voice belongs to our producer. He’s been sitting beside me at the desk all evening.\n\nLoad Bind with the same two fives. Before the first buy, decide who stays on the far site when the noise starts. A single sound cue can pull three defenders across the map while the spike is still sitting outside the first doorway.\n\nCall the last place someone actually saw the spike. Stay with your assigned team until the Standard match is decided. The producer would like his microphone switched off.",
        steps: ["Load Bind in a Standard custom game with the same teams.",
          "Pick a teammate to watch the other site before rotating on a teleporter sound.",
          "Call the last confirmed position of the spike. Finish the match with the assigned roster."],
        tip: "Tell the team what you actually saw. Hearing a teleporter and seeing the spike go through it are two very different calls."
      },
      {
        title: "Leave the tape running",
        story: "Three reels arrived from Haven marked A, B and C. Two are blank. The third has ten voices arguing over who gets to keep the recording. For the first time all night we have no idea how the opening round goes.\n\nHaven gives the defense three sites to cover with five people. Agree on a short call for a lost sightline and decide who can move first without leaving a site empty. On attack, listen for that first rotation before you commit the spike.\n\nKeep the same ten linked accounts in the Standard lobby and play the last map to its conclusion. We’ve put a fresh reel in the machine. This one’s yours.",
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
  if(hasOperation(c.gameSlug))return operationMission(c,viewer);
  const trial=trialInfo(c.gameSlug);
  if(trial && c.template.key==="series-"+c.gameSlug && c.template.version===1){
    const i=c.next, stage=trialStory(c.gameSlug)?.chapters[i], chapter=c.chapters[i];
    if(!stage || !chapter)return;
    const me=c.players.find(p=>!p.bot && p.id===viewer);
    const partner=c.players.find(p=>!p.bot && me && p.id!==me.id && (trial.versus?p.team!==me.team:p.team===me.team));
    const previous=c.chapters[i-1];
    const lead=[previous?.evidence ? previous.name+" is in the books." : "",
      partner?(trial.versus?"Against ":"With ")+partner.name+"." : ""].filter(Boolean).join(" ");
    return {
      title:stage.name,chapter:i+1,art:"trial-"+c.gameSlug,sender:trial.sender,recipient:me?.name??"Crew",lead,
      story:stage.briefing,rule:trial.setup,voice:undefined,note:chapter.edit?chapter.briefing:undefined,
      orders:[{team:me?.team??"Crew",role:trial.mode,goal:trial.steps[i],tip:trial.tips[i],
        steps:[trial.join,trial.steps[i],"Stay connected until the final result is recorded."] as [string,string,string]}],
    };
  }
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
    rule: game === "valorant" ? "Each match win counts once. Play all three matches with your linked accounts."
      : game === "mindustry" ? "Use /pb followed by your own code. Keep the code private. Everyone shares the result when the core falls or the crew survives the target wave."
      : "Use your registered Factorio name. Each mission starts fresh and counts production across the whole crew."
  };
}

export function seriesEnding(c: Campaign, viewer?: string|null) {
  if(hasOperation(c.gameSlug))return operationEnding(c,viewer);
  if(trialInfo(c.gameSlug) && c.template.key==="series-"+c.gameSlug && c.template.version===1){
    if(c.next!==c.chapters.length || !c.chapters.every(ch=>ch.evidence))return;
    const ending=trialEnding(c.gameSlug,c.chapters.map(ch=>ch.evidence!.winner),winner=>{
      const team=c.players.filter(p=>p.team===winner);
      return team.length===1 ? team[0].name : winner;
    });
    const me=c.players.find(p=>!p.bot && p.id===viewer);
    return ending && me ? me.name+", here’s the last report. "+ending : ending;
  }
  const game = storyGame(c);
  if (!game || c.next !== c.chapters.length || !c.chapters.every(ch => ch.evidence)) return;
  const me = c.players.find(p => !p.bot && p.id === viewer);
  const won = c.chapters.at(-1)?.evidence?.winner;
  const ending = dispatches[game].ending[won ? 0 : 1];
  return (me ? me.name + ", here’s the last message. " : "") + ending;
}
