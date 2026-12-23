/**
 * What a game actually is, read from its own writing.
 *
 * Catalog tags are uneven: BallisticNG has none, while "Indie" sits on 81
 * games. These are the ideas players shop by, so two games that share one are
 * alike even when nobody tagged them. `label` is shown on the card as the
 * reason for the recommendation, so it has to read well on its own.
 */
export interface Concept {
  label: string;
  /** Matched against lowercase text. */
  match: RegExp;
}

const c = (label: string, match: RegExp): Concept => ({ label, match });

export const CONCEPTS: Concept[] = [
  // Racing and driving
  c("Anti-gravity racing", /\banti-?gravity rac|\bwipeout\b|\bf-zero\b|\bhover ?(craft|bike|racer)/g),
  c("Kart racing", /\bkarts?\b|\bmario kart\b/g),
  c("Combat racing", /\bcombat rac(er|ing)|\bracing (with|and) weapons|\bweapon pickups?\b.*\b(race|lap|track)|\bvehicular combat/g),
  c("Rally driving", /\brally (car|driv|rac|sim|stage)\w*|\brallying\b|\bpace ?notes?\b/g),
  c("Drifting", /\bdrift(ing|s)?\b/g),
  c("Driving sim", /\b(driving|racing) sim(ulat\w+)?\b|\bsim rac\w+|\btyre\b|\btire (grip|wear|model)/g),
  c("Track building", /\btrack (editor|builder)|\bcustom tracks\b/g),
  // Shooters
  c("Arena shooter", /\barena (shooter|fps)|\brocket jump|\bstrafe-?jump|\bdeathmatch\b/g),
  c("Tactical shooter", /\btactical (shooter|fps)|\bbomb(site| site| plant)|\bdefus(e|al|ing)\b|\bcounter-strike\b/g),
  c("Hero shooter", /\bhero(-based)? shooter|\boverwatch\b/g),
  c("Class-based teams", /\bclass-based\b|\bengineers?\b.*\bmedics?\b|\bmedics?\b.*\bengineers?\b/g),
  c("Battle royale", /\bbattle royale\b/g),
  c("Combined-arms battles", /\bcombined[- ]arms\b|\binfantry\b.*\btanks?\b.*\b(aircraft|planes|helicopters)|\blarge-scale (war|battle)/g),
  c("Retro shooter", /\bboomer shooter|\bretro (fps|shooter)|\bdoom\b|\bduke nukem\b|\bbuild engine\b/g),
  c("Looter shooter", /\bloot(er)?[- ]shooter/g),
  c("Run and gun", /\brun[- ]and[- ]gun\b/g),
  c("Shoot 'em up", /\bshoot[- ]?'?em[- ]ups?\b|\bshmups?\b|\bbullet hell\b/g),
  c("Twin-stick shooting", /\btwin[- ]stick\b|\btop-down (shooter|action)/g),
  c("Story shooter", /\b(cinematic|story-driven|narrative|single-player) (shooter|fps)|\bhalf-life\b/g),
  c("Mechs", /\bmechs?\b|\bbattlemechs?\b|\bmecha\b/g),
  // Strategy
  c("Base building RTS", /\bbase[- ]building\b|\bbuild (a|your) base\b|\bcommand (&|and) conquer\b|\bred alert\b/g),
  c("Real-time tactics", /\breal-time tactic|\bno base(s|[- ]building)\b|\breinforcements\b.*\b(battle|terrain)/g),
  c("Turn-based tactics", /\bturn-based (tactic|combat|battle|strategy)|\bhex(es|agon\w*| grid| map)?\b/g),
  c("4X empire building", /\b4x\b|\bcivilization\b|\btech(nology)? tree\b.*\bcit(y|ies)\b/g),
  c("City building", /\bcity[- ]build(er|ing)|\bzoning\b|\bsimcity\b|\bcity planner\b|\bmayor\b/g),
  c("Management sim", /\bmanagement (sim|game)|\btycoon\b|\btheme park\b|\brun(ning)? a (hospital|park|business|company)\b/g),
  c("Transport tycoon", /\btransport (tycoon|network|empire|company)|\brailways?\b|\btrain (routes?|lines?|network)|\bfreight\b/g),
  c("Colony sim", /\bcolony (sim|manage|build)\w*|\bcolonists?\b|\bsettlers?\b/g),
  c("Factory automation", /\bfactor(y|ies)\b.*\b(automat\w+|conveyor)|\bconveyor\b|\bproduction (line|chain)s?\b/g),
  c("Tower defense", /\btower defen[cs]e\b/g),
  c("Castles and sieges", /\bcastle[- ](build|sim|defen)\w*|\bbuild(ing)? (a |your )?castles?\b|\bsiege (weapon|engine)s?\b/g),
  c("MOBA", /\bmoba\b|\bthree lanes\b|\blane opponent|\bjunglers?\b/g),
  c("Card battling", /\bcard (game|battler)|\bdeck[- ]?build\w*|\byour deck\b/g),
  c("Board game style", /\bboard game|\bchess\b/g),
  c("Dungeon management", /\bdungeon keeper\b|\bdungeon (management|building)/g),
  c("Command a hero army", /\bheroes of might\b|\byour hero(es)?\b.*\barm(y|ies)\b/g),
  // Role-playing
  c("Action RPG loot", /\bdiablo\b|\baction rpg\b.*\bloot\b|\bloot\b.*\bbuilds?\b/g),
  c("Dungeon crawling", /\bdungeon[- ]crawl\w*|\bdungeons?\b/g),
  c("Open-world RPG", /\bopen[- ]world (rpg|role)|\belder scrolls\b|\bmorrowind\b|\bdaggerfall\b/g),
  c("Choices and dialogue", /\bdialogue (choices|options|trees?)|\bbranching (story|dialogue|campaign)|\bmoral (choice|alignment)|\bcompanions?\b.*\b(influence|dialogue|quest)/g),
  c("Immersive sim", /\bimmersive sim\w*|\bsystem shock\b|\bdeus ex\b/g),
  c("Stealth", /\bstealth(y|ily)?\b|\bsneak(ing|s)?\b|\bguards?\b.*\b(shadows?|patrol)/g),
  c("Roguelike runs", /\brogue-?li(ke|te)s?\b|\bpermadeath\b|\beach run\b|\bprocedural(ly)?[- ]generated (dungeon|floor|level)/g),
  c("Creature collecting", /\bpok[eé]mon\b|\bcreature[- ]collect|\bcatch(ing)? (creatures|monsters)/g),
  c("Soulslike combat", /\bsouls-?like\b|\bdark souls\b|\bbloodborne\b/g),
  c("MMO", /\bmmorpgs?\b|\bmassively multiplayer (online )?(role|rpg)/g),
  c("Raids and guilds", /\braids?\b.*\bguilds?\b|\bguilds?\b.*\braids?\b/g),
  c("Player-run economy", /\bplayer(-run|-driven| run) (economy|market|cities)/g),
  c("Realm against realm", /\brealm (vs|versus|against)\b|\bterritory (control|war)|\bfaction war/g),
  // Survival and sandbox
  c("Survival crafting", /\bsurvival[- ]craft\w*|\bcraft\w*\b.*\bsurviv\w+|\bsurviv\w+\b.*\bcraft\w*/g),
  c("Voxel worlds", /\bvoxels?\b|\bblock(-based|y) world|\bminecraft\b/g),
  c("Zombies", /\bzombies?\b|\bundead horde/g),
  c("Survival horror", /\bsurvival horror\b|\bresident evil\b/g),
  c("Psychological horror", /\bpsychological horror\b|\bcreepy\b|\bdread\b/g),
  c("Post-apocalyptic", /\bpost-?apocaly\w+|\bwasteland\b|\bthe zone\b/g),
  c("Cozy life sim", /\bcozy\b|\blife sim\w*|\bfarm(ing| sim)\b.*\b(town|village|crops?)/g),
  c("Physics toybox", /\bphysics (sandbox|toy|playground|puzzle)|\bragdoll/g),
  // Space and flight
  c("Space trading", /\bspace trad\w+|\btrad(e|ing)\b.*\b(cargo|starship|star system)|\bprivateer\b/g),
  c("Space dogfights", /\bdogfight\w*|\bwing commander\b|\bspace combat\b|\bx-wing\b/g),
  c("Space exploration", /\bstar systems?\b|\bexplor\w+\b.*\bgalaxy\b/g),
  c("Flight sim", /\bflight (sim\w*|model)|\bcockpit\b/g),
  c("Naval combat", /\bnaval\b|\bbroadsides?\b|\bsailing ship|\bsubmarines?\b/g),
  c("Pirates", /\bpirates?\b/g),
  c("Drones", /\bdrones?\b/g),
  // Platforming, brawling, arcade
  c("Metroidvania", /\bmetroidvania\b|\bcastlevania\b|\bmetroid\b/g),
  c("Precision platforming", /\bplatform(er|ing)\b|\bmega man\b/g),
  c("Beat 'em up", /\bbeat[- ]?'?em[- ]ups?\b|\bbrawlers?\b|\bstreets of rage\b/g),
  c("One-on-one fighting", /\b(2d|versus|one-on-one) fight(er|ing)|\bfighting game|\bcombos?\b.*\b(super|guard|block)\w*/g),
  c("Platform fighter", /\bplatform fighter\b|\bsmash bros/g),
  c("Zelda-style adventure", /\bzelda\b/g),
  c("Sonic-style speed", /\bsonic\b/g),
  c("Bullet heaven", /\bbullet heaven\b|\bvampire survivors\b/g),
  c("Pinball tables", /\bpinball\b/g),
  c("Idle progress", /\bidle (game|slayer|progress)|\bclicker\b/g),
  c("Artillery battles", /\bartillery (game|duel)|\bworms\b/g),
  // Sports and party
  c("Soccer", /\bfootball\b|\bsoccer\b|\bgoalkeep\w+/g),
  c("Basketball", /\bbasketball\b|\bdunks?\b/g),
  c("Baseball", /\bbaseball\b|\bpitch(er|ing) (and|a) batt?/g),
  c("Hockey", /\bhockey\b|\bpuck\b/g),
  c("Fishing", /\bfishing\b|\bangl(er|ing)\b/g),
  c("Cue sports", /\bbilliards\b|\b8-ball\b|\bsnooker\b/g),
  c("Career mode", /\bcareer mode\b|\bmanage a (team|club)\b/g),
  c("Social deduction", /\bsocial (?:deduction|deception)\b|\bimpost[oe]rs?\b|\btraitors?\b|\bhidden roles?\b|\bsuspicion\b[^.!?\n]{0,60}\bshapeshift/g),
  c("Party games", /\bparty games?\b|\bminigames?\b|\bmini-games?\b/g),
  c("Co-op chaos", /\bovercooked\b|\bco-?op\w*\b.*\bchaos\b/g),
  c("Guessing games", /\bguess(ing)? (the|games?)\b|\bword (game|puzzle)/g),
  c("Point-and-click", /\bpoint[- ]and[- ]click\b/g),
  c("Puzzles", /\bpuzzles?\b/g),
  // Settings
  c("World War II", /\bworld war (ii|two|2)\b|\bwwii\b|\bnormandy\b/g),
  c("Modern military", /\bmodern (military|warfare)|\bmilitary sim\w*/g),
  c("Star Wars", /\bstar wars\b|\bjedi\b|\bsith\b/g),
  c("Cyberpunk", /\bcyberpunk\b|\bcorporat\w+\b.*\bcyborgs?/g),
  c("Superheroes", /\bsuperhero(es)?\b|\bmarvel\b|\bx-men\b/g),
  c("Martial arts", /\bmartial arts?\b|\bwuxia\b|\bkung fu\b/g),
  c("Anime style", /\banime\b/g),
  c("High fantasy", /\b(elves|orcs|dwarves|dwarfs)\b/g),
  c("Ancient history", /\b(roman|rome|antiquity|ancient (civ|history|world|empire)\w*|medieval)\b/g),
  c("Comedy", /\b(comedy|satire|slapstick|spoof)\b/g),
];
