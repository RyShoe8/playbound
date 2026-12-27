// One-on-one campaigns on PlayBound servers. The cards, orders, map pins and
// results all read from here, and game-host/campaignDuels.json names the maps.
// To add a game, add both entries plus a score reader in campaignDuels.js.
export const duelStories = [
  {
    key: "duel-openarena",
    slug: "openarena",
    game: "OpenArena",
    title: "Two Keys",
    label: "Duel · 1v1",
    story: "A landlord rented the same three arenas to two tenants. Play a duel in each one. Whoever wins the most keeps the lease.",
    summary: "Three arenas. Two tenants. One lease, signed twice.",
    setup: "Both players must ready up. PlayBound opens a private server and gives each of you a seat.",
    credit: "Real gameplay · Bot match · OpenArena maps and art are GPL",
    sender: "The letting agent",
    role: "OpenArena · 1v1",
    goal: "Finish the match with more frags than the other tenant.",
    rule: "First to 15 frags, or the most after 10 minutes. A level score goes to sudden death.",
    contact: "The other key belongs to",
    log: "Tenancy file",
    caption: "The property · Floor plans",
    pins: [[17, 82], [50, 82], [83, 82]],
    chapters: [
      {
        name: "Slime Facility", title: "Mind the floor",
        story: "The listing said “warm, characterful, close to industry”. The agent showed one tenant round on Monday and the other on Tuesday, and both of them signed before the smell got through the paperwork. Now there are two removal vans outside and one front door.\n\nSlime Facility is small and stacked. The rocket launcher and the railgun are both worth the walk, and there are two sets of combat armor to argue over. Three jump pads will get you upstairs in a hurry. Nobody has fixed the floor, so look where you’re landing.\n\nWin the duel and your name goes on the letterbox. The other tenant can take it up with the agent.",
        steps: ["Learn where the rocket launcher, railgun and lightning gun sit before you chase anyone.", "Take the combat armor whenever it’s back. There are two, so a rival can’t guard both.", "Listen for the jump pads and teleporters. Aim at the exit, not the entrance."],
        tip: "Falling in costs you the point your rival couldn’t earn. Fight near a wall when the floor is glowing.",
      },
      {
        name: "A Bad Place", title: "As described",
        story: "The second property is called A Bad Place. The agent says that’s a family name. He also says the heating is included, which turns out to mean the lava. Both tenants have already forwarded their post here.\n\nThe armor is the reason to live on this side of town. There’s one heavy suit and a mega health, a long way from being safe. Five teleporters connect the rooms, so a rival who’s losing can leave in the middle of the conversation.\n\nKeep moving between the big pickups. Whoever arrives second usually gets to read the inventory over the other one’s shoulder.",
        steps: ["Find the heavy armor and the mega health, then plan a lap that passes both.", "Pick up one of the two rocket launchers early. Use it to push people toward the lava.", "When a rival teleports out, take the armor before you follow."],
        tip: "Everybody leaves a teleporter facing the same way. Be waiting, or be somewhere else.",
      },
      {
        name: "The Space Spire", title: "The penthouse",
        story: "The agent saved the best for last. The Space Spire has views on every side and nothing underneath. He mailed one tenant the front door key and the other tenant the back door key, then changed his number.\n\nThis one is all height. Eleven jump pads link the platforms and a bad landing ends the visit. Shotguns are everywhere, the railgun is worth a climb, and there’s only one rocket launcher in the building.\n\nIt’s the last duel on the lease. Win it, and mind the step on your way in.",
        steps: ["Ride every jump pad once in the warmup. Remember where each one drops you.", "Hold the high ground with the railgun, then move before your rival works out the angle.", "Use rockets to knock people off the edge. The fall does the rest."],
        tip: "Someone in the air can’t change their mind. Shoot where the jump pad is sending them.",
      },
    ],
    ending: ["The agent has sent a fresh lease with one name on it. It’s yours. The deposit is, regrettably, nonrefundable.", "The other tenant has changed the locks. The agent says a fourth property has just come up."],
    honors: ["Moving in", "Second viewing", "Name on the lease", "Whole portfolio"],
    // Example board only. Nobody played these.
    sample: [[1, "15–11", [[14, 12], [11, 15]]], [0, "15–9", [[15, 9], [9, 15]]], [0, "12–10", [[12, 11], [10, 13]]]],
  },
  {
    key: "duel-xonotic",
    slug: "xonotic",
    game: "Xonotic",
    title: "Lights Out",
    label: "Duel · 1v1",
    story: "Half the city lost power and two electricians got the same call-out. Follow the fault through three duels. Whoever wins the most sends the invoice.",
    summary: "One power cut. Two electricians. Nobody agreed who’s billing.",
    setup: "Both players must ready up. PlayBound opens a private server and gives each of you a seat.",
    credit: "Real gameplay · Bot match · Xonotic maps and art are GPL",
    sender: "Grid control",
    role: "Xonotic · 1v1",
    goal: "Finish the match with a higher score than the other electrician.",
    rule: "First to 15, or the highest score after 10 minutes. A level score gets extra time, then a rematch.",
    contact: "The other van belongs to",
    log: "Fault log",
    caption: "The circuit · Floor plans",
    pins: [[17, 82], [50, 82], [83, 82]],
    chapters: [
      {
        name: "Fuse", title: "Somebody pulled it",
        story: "At 21:04 every light east of the river went off. Grid control sent an electrician. A second dispatcher, who hadn’t looked up from their crossword, sent another one. They met at the fuse box, and the fuse was gone.\n\nFuse is a tight, tall building with a lot of dark corners. The Vortex is the long-range answer and the Devastator settles most arguments indoors. There are two big suits of armor and one Mega Health, so someone is always walking into a fight better dressed.\n\nWin the duel to log the fault under your name. The fuse is still missing. Grid control would like to know who has it.",
        steps: ["Find the Mega Health and both big armors. Run a lap that takes in all three.", "Use the Vortex down the long sightlines and the Devastator in the rooms.", "Watch both teleporters. A rival who disappears has to come out somewhere."],
        tip: "Leave a little health on the floor when you don’t need it. It’s there for you, and it tells you if someone else came by.",
      },
      {
        name: "Darkzone", title: "The wrong switch",
        story: "The fault moved. Somebody at Darkzone has been drawing enough current to run a small town, and the meter has been turned to face the wall. The caretaker let both electricians in through different doors and went home.\n\nThere are two Devastators here, so nobody has to go without. The Mega Armor and Mega Health are the real wages. Four teleporters cut the building into pieces, and it’s easy to leave a fight through a doorway you meant to walk past.\n\nTake the match and trace the cable. It goes down, then it goes back toward the city.",
        steps: ["Take the closest Devastator, then go straight for the Mega Armor.", "Count how long each mega takes to come back. Be there first the second time.", "Keep the Hagar or the Mortar ready for stairs and doorways."],
        tip: "If you’re behind, stop trading shots and take a mega away from your rival. That’s worth more than one hit.",
      },
      {
        name: "Final Rage", title: "Restoring power",
        story: "The cable ends at Final Rage. Behind the last panel is the missing fuse, wired to a kettle, a heater and what appears to be a very good stereo. Grid control has asked for a name to put on the report. It has space for one.\n\nIt’s a small arena and everything in it goes upward. Three jump pads feed the top level, where the Vortex sees nearly everything. The megas are close enough together that one good minute can decide the match.\n\nWin this one and flip the switch. The whole city’s waiting, and the other electrician has already started typing.",
        steps: ["Learn the three jump pads. Each is the quickest way up and the easiest place to get hit.", "Take the Vortex to the upper level. Drop down as soon as you’re spotted.", "Hold one mega and contest the other. Don’t let a rival have both."],
        tip: "A rival on a jump pad follows a fixed path. Put the shot where they’re going.",
      },
    ],
    ending: ["The lights came back at 23:51, street by street. The invoice went out at 23:52 with your name on it.", "The lights are on and the other van has gone. Grid control suggests bringing a spare fuse next time."],
    honors: ["First call-out", "Back on the grid", "Signed off", "Full power"],
    sample: [[0, "15–12", [[15, 13], [12, 15]]], [1, "13–15", [[13, 15], [15, 14]]], [0, "15–8", [[15, 8], [8, 15]]]],
  },
];

const bySlug = new Map(duelStories.map(duel => [duel.slug, duel]));
const byKey = new Map(duelStories.map(duel => [duel.key, duel]));
export const duelForGame = slug => bySlug.get(slug);
export const duelForKey = key => byKey.get(key);

export const duelCards = duelStories.map(duel => ({
  slug: duel.slug,
  key: duel.key,
  players: [2, 2],
  versus: true,
  title: duel.title,
  game: duel.game,
  label: duel.label,
  story: duel.story,
  chapters: duel.chapters.length,
  sample: duel.chapters[0].name,
  gameplay: true,
  credit: duel.credit,
  setup: duel.setup,
}));
