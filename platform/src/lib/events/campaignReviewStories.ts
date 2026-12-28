import type { SeriesGame } from "./campaignFormats";
import type { CampaignTemplate } from "./campaignTemplates";

// Story drafts for the admin review. Transport and live eligibility are
// separate decisions. A draft must never select a reader or open a room.
type Story = Pick<CampaignTemplate,"summary"|"chapters">;
const drafts = {
  "unreal-tournament": {
    summary:"Two teams, two flags and a perfectly good plan that starts falling apart the second somebody says “I’ve got it.” Win the capture count on each map.",
    chapters:[
      {name:"You take the flag", briefing:"You’re on the away run. Pick a route back before you touch their flag. Leave one teammate at home. If both flags are out, your carrier has nowhere to score."},
      {name:"I thought you had ours", briefing:"Their runner knows the shortcut now. Call the exit, cut off the return and get your flag back to base. The person with the most frags can still lose this match."},
      {name:"One last crossing", briefing:"The carrier’s armor is gone. Take the corner first and give them a clear run home. Hit the capture limit or hold the lead until time runs out."},
    ],
  },
  "swat-4-gold-edition": {
    summary:"Dispatch has three calls for the same entry team. The first two need a successful mission. On the last call, every civilian has to make it out.",
    chapters:[
      {name:"Noise complaint", briefing:"The caller heard a crash upstairs. Your partner heard a second one behind the door you just passed. Clear the rooms in order, secure anyone who surrenders and finish the mission together."},
      {name:"A familiar voice", briefing:"Someone on the line recognizes one of the suspects. Split the work. One officer covers the next doorway while the other restrains and reports. A clean entry still needs a mission win."},
      {name:"Count them twice", briefing:"Dispatch is reading names off a list. One person is still missing. Check behind the last door, secure every civilian and complete the mission. Both results have to be on the report."},
    ],
  },
  "star-wars-jedi-knight-jedi-academy": {
    summary:"The academy booked the same training room twice. Both squads turned up with sabers. The instructor decided to keep score.",
    chapters:[
      {name:"First to the floor", briefing:"Go in together. A teammate who gets cornered has a much better chance if you’re already there. Keep an eye on the team score. The higher total at the whistle wins."},
      {name:"Mind the drop", briefing:"One of the instructors has penciled “spatial awareness” into the lesson plan. Fight with your back to solid ground and make the other squad take the risky approach. Win the team round."},
      {name:"The make-up exam", briefing:"One last team match. When the score gets close, make the other squad come to you. The academy records the final red and blue totals. A draw earns neither squad the win."},
    ],
  },
  "total-annihilation-commander-pack": {
    summary:"Two commanders keep landing on the same patch of metal. Each Open Annihilation duel ends when one of them goes up in smoke.",
    chapters:[
      {name:"Stake a claim", briefing:"You found the deposit first. The other commander found your extractor. Put scouts on the approaches, then take out their commander while yours is still standing."},
      {name:"The salvage crew", briefing:"Yesterday’s front line is today’s resource pile. Keep a construction unit near the wreckage and give it a guard. Spend the reclaimed metal on a way through to the enemy commander."},
      {name:"Blast radius", briefing:"You’ve got their commander cornered. This is a terrible time to send yours in for a closer look. Finish the duel from a safe distance. Only a single surviving commander settles it."},
    ],
  },
  minecraft: {
    summary:"The crew left a half-built mining camp and one very specific rule. Everyone earns their own tools. Take the same Java world from stone picks to diamonds.",
    chapters:[
      {name:"The first night shift", briefing:"The tool chest is empty. Get everyone underground with a wooden pick and earn Stone Age. Check that each new miner has the advancement before you move on."},
      {name:"Hot work", briefing:"One furnace and a queue of people insisting they were here first. Take turns collecting an iron ingot so each miner earns Acquire Hardware. Keep this world for the last shift."},
      {name:"The blue seam", briefing:"Someone spotted a flash of blue over the lava. Bring water and an iron pick. Once the diamonds are safe, pass one around so every miner earns Diamonds! in this world."},
    ],
  },
} satisfies Partial<Record<SeriesGame,Story>>;

export function reviewStory(slug:string): Story | undefined {
  return Object.hasOwn(drafts,slug) ? drafts[slug as keyof typeof drafts] : undefined;
}
