import type { ModSeed } from "./modSeedHelpers";

// Only Outcast packages. Published metadata is also checked against the launcher's allowlist.
const packages = [
  {
    "slug": "jk2-the-ladder",
    "url": "https://jkhub.org/files/file/4205-the-ladder/",
    "sha256": "cb694c98b42f93f33b6fd93244273d85e6f9df403f3730296debb79e2decfeea",
    "bytes": 12406085,
    "folder": "pb4205",
    "title": "The Ladder",
    "author": "MGummelt",
    "description": "How long can Kyle stay on his feet when the next wave is already on its way? This is the combat break you want when you have ten minutes and absolutely no interest in finding a keycard.",
    "year": 2002
  },
  {
    "slug": "jk2-the-dark-alliance",
    "url": "https://jkhub.org/files/file/3867-the-dark-alliance/",
    "sha256": "457c52e214ac56126be603009b686550906f70c3882cc79c33f475da464f1d27",
    "bytes": 18336879,
    "folder": "pb3867",
    "title": "The Dark Alliance",
    "author": "Steven Brown (Blaster)",
    "description": "Play The Mainframe first. Blaster picks up the story with a prologue, three playable chapters and an epilogue. Pick New Game and set your difficulty once the mod loads.",
    "year": 2002
  },
  {
    "slug": "jk2-the-mainframe",
    "url": "https://jkhub.org/files/file/3866-the-mainframe/",
    "sha256": "0f05c67c7d6744a6a0b148fb05c6647eb21337f7b31b1ca17325bc0501e8b498",
    "bytes": 6817557,
    "folder": "pb3866",
    "title": "The Mainframe 2.0",
    "author": "Steven Brown (Blaster)",
    "description": "A rescue mission with a very familiar heavy breather waiting for you. Version 2.0 puts a whole new level in front of the original confrontation and gives Luke a better shot at surviving it.",
    "year": 2002
  },
  {
    "slug": "jk2-nemesis-of-katarn",
    "url": "https://jkhub.org/files/file/536-nemesis-of-katarn/",
    "sha256": "e5822f2de2859965e80b9f6c96eddc5a8649a63cb35dc5279815c909e67d806a",
    "bytes": 85459924,
    "folder": "pb536",
    "title": "Nemesis of Katarn",
    "author": "Livingdeadjedi",
    "description": "Head back to Bespin for a campaign that winds through the lower levels and into the carbon freezing chamber. Start a new game with the mod loaded to see how the trip unfolds.",
    "year": 2003
  },
  {
    "slug": "jk2-a-plot-is-brewing-in-the-outer-rim",
    "url": "https://jkhub.org/files/file/2293-a-plot-is-brewing-in-the-outer-rim/",
    "sha256": "219294c77d2ed91bb6a28dfdca48812a7757f816cf031e83f46d9bf3e93b2417",
    "bytes": 129595151,
    "folder": "pb2293",
    "title": "A Plot Is Brewing in the Outer Rim",
    "author": "Jeff Zak",
    "description": "Six maps, a limited supply of ammunition and exactly zero Jedi tricks to get you out of trouble. Suddenly that extra ammo counter makes a whole lot of sense.",
    "year": 2015
  },
  {
    "slug": "jk2-mercenary-kyle",
    "url": "https://jkhub.org/files/file/2414-mercenary-kyle/",
    "sha256": "6fb0e1336446c3e23fca98875552430480630fb44da0b7c84a0db907700bbdec",
    "bytes": 2910493,
    "folder": "base",
    "title": "Mercenary Kyle",
    "author": "Infinity Blade",
    "description": "Take Kyle back to his mercenary days in the multiplayer lineup. We leave the separate single-player replacement out so your campaign Kyle stays put.",
    "year": 2003
  },
  {
    "slug": "jk2-hapslashs-improved-stormtrooper",
    "url": "https://jkhub.org/files/file/1124-hapslashs-improved-stormtrooper/",
    "sha256": "8acb56c13039965adc29dc7bfd865f00e0c79fadac213456f3d398a70db5ca99",
    "bytes": 1565378,
    "folder": "base",
    "title": "HapSlash's Improved Stormtrooper",
    "author": "HapSlash",
    "description": "Give the Empire a more screen-accurate suit of armor, right down to the team variants. We leave the optional E-11 replacement out of the install.",
    "year": 2004
  },
  {
    "slug": "jk2-han-solo",
    "url": "https://jkhub.org/files/file/827-han-solo/",
    "sha256": "d842af201e5ede5008e6417e244d55abcaa68976a2ea27ec6c13b1a72ae02826",
    "bytes": 2482688,
    "folder": "base",
    "title": "Han Solo",
    "author": "Major Clod",
    "description": "Pick your favorite Han from the original trilogy. All three looks come with the character pack, and the optional blaster swap stays out of your other loadouts.",
    "year": 2002
  },
  {
    "slug": "jk2-mara-jade",
    "url": "https://jkhub.org/files/file/3865-mara-jade/",
    "sha256": "1265e5d0d8336b70bd3680e9b31b91129ded375c8b5c31ea7a458f5bbe63b96e",
    "bytes": 7606744,
    "folder": "base",
    "title": "Mara Jade",
    "author": "Edward Peretti",
    "description": "Put Mara Jade on the Outcast multiplayer roster with Edward Peretti's reworked character model.",
    "year": 2021
  },
  {
    "slug": "jk2-jar-jar-binks",
    "url": "https://jkhub.org/files/file/831-jar-jar-binks/",
    "sha256": "3e4175986d9de8a45d416638a05c61c897699053375b931c4794f0daeaafc351",
    "bytes": 1719911,
    "folder": "base",
    "title": "Jar Jar Binks",
    "author": "Major Clod",
    "description": "You can spend years perfecting your lightsaber technique and still get knocked off a ledge by Jar Jar. Major Clod includes a generic Gungan too.",
    "year": 2002
  },
  {
    "slug": "jk2-sith-stalker",
    "url": "https://jkhub.org/files/file/625-sith-stalker/",
    "sha256": "0c690e9e9f5346d3eb33625ef662bd2677798bbd9b40db2b98408d9c49530274",
    "bytes": 8681026,
    "folder": "base",
    "title": "Sith Stalker",
    "author": "Darth Shiftee",
    "description": "Bring the armored Sith Stalker look from The Force Unleashed into an Outcast duel.",
    "year": 2011
  },
  {
    "slug": "jk2-shaak-ti-vm",
    "url": "https://jkhub.org/files/file/572-shaak-ti-vm/",
    "sha256": "826c6da1adb9310a30deff5482fe2c727f10bab41a9d2e9d1d3faaaa8bb747d2",
    "bytes": 532408,
    "folder": "base",
    "title": "Shaak Ti VM",
    "author": "neomarz1 and Aaron",
    "description": "Take the Attack of the Clones version of Shaak Ti into multiplayer. The striped head tails make this Jedi easy to pick out across an arena.",
    "year": 2003
  },
  {
    "slug": "jk2-haps-imperial-officer",
    "url": "https://jkhub.org/files/file/2801-haps-imperial-officer/",
    "sha256": "e08c185437520bf38b2feb1c54a4c888d8d79cf67618868d029c058f57f56138",
    "bytes": 2738343,
    "folder": "base",
    "title": "Hap's Imperial Officer",
    "author": "HapSlash and Infinity Blade",
    "description": "Look closely at the rank badges, belt boxes and code cylinders. This officer replacement also trades the usual team colors for full uniforms.",
    "year": 2016
  },
  {
    "slug": "jk2-seventh-sister",
    "url": "https://jkhub.org/files/file/2791-seventh-sister/",
    "sha256": "f38cd0cbb8639ce3b97adc6fe028d337a1eee41ee6d57304e57990f6c62cfd4f",
    "bytes": 6007217,
    "folder": "base",
    "title": "Seventh Sister",
    "author": "Jeff",
    "description": "Drop a Rebels Inquisitor into the Outcast player selection. Bring your own saber skills.",
    "year": 2016
  },
  {
    "slug": "jk2-lord-desann-jk2",
    "url": "https://jkhub.org/files/file/3553-lord-desann-jk2/",
    "sha256": "355926f4452adb4526483ccb9f4e79d3607080d4d5672eba3100dd7a96de9d23",
    "bytes": 4610876,
    "folder": "base",
    "title": "Lord Desann JK2",
    "author": "Tompa9",
    "description": "Give Kyle's old nemesis a new look with Tompa9's Jedi Outcast build of Lord Desann.",
    "year": 2019
  },
  {
    "slug": "jk2-zarah",
    "url": "https://jkhub.org/files/file/3109-zarah/",
    "sha256": "01fef1424a5c4ba048f06ab16403cc93e6da868488be9777c1818c24e128acf3",
    "bytes": 35601601,
    "folder": "base",
    "title": "Zarah",
    "author": "Vezonia",
    "description": "Give the usual Jedi and Sith lineup a break. Vezonia's original character comes straight from the underworld.",
    "year": 2016
  },
  {
    "slug": "jk2-leela-civilian",
    "url": "https://jkhub.org/files/file/992-leela-civilian/",
    "sha256": "9aba4cf446c798827e508a0c0d0fc7bbfea6752c80b5ea8bbe85c90d9e837c05",
    "bytes": 4112318,
    "folder": "base",
    "title": "Leela Civilian",
    "author": "Kliff Edge",
    "description": "Add Leela to the character lineup while keeping Jan in her usual campaign role. The optional Jan replacement stays in the archive.",
    "year": 2004
  },
  {
    "slug": "jk2-jacen-solo",
    "url": "https://jkhub.org/files/file/2727-jacen-solo/",
    "sha256": "963c9ca7e9a352988574189fac470907b864540cb7f000105b1142494d859d7c",
    "bytes": 1070354,
    "folder": "base",
    "title": "Jacen Solo",
    "author": "bleek and Wanderer",
    "description": "Bring another member of the Solo family into multiplayer. This pack pairs Jacen with a separate saber package.",
    "year": 2002
  },
  {
    "slug": "jk2-imperial-base-officers",
    "url": "https://jkhub.org/files/file/3264-imperial-base-officers/",
    "sha256": "e325819fb1d50a6242d286f1c50b4327c5217c89eed5ba4e3e6f6beefbed0321",
    "bytes": 1707907,
    "folder": "base",
    "title": "Imperial Base Officers",
    "author": "Barricade24",
    "description": "These reskins use HapSlash's Imperial Officer as the starting point for a new set of Imperial base uniforms.",
    "year": 2017
  },
  {
    "slug": "jk2-enhanced-skins",
    "url": "https://jkhub.org/files/file/2231-enhanced_skins/",
    "sha256": "2e2e92fff73aa24495232fc244748e00a8f4acfb6a523ac9b66dcdac814d98b3",
    "bytes": 49961709,
    "folder": "base",
    "title": "Enhanced Skins",
    "author": "fly3r",
    "description": "Refresh familiar Outcast faces and outfits with more detailed textures. Other skins that replace the same characters can change which version you see.",
    "year": 2015
  },
  {
    "slug": "jk2-dark-forces-ii-kyle-katarn-with-jacket-jkjo-version",
    "url": "https://jkhub.org/files/file/3263-dark-forces-ii-kyle-katarn-with-jacket-jkjo-version/",
    "sha256": "52ddeeeaf75367d131f4b9e8b9a5f306fa5d3aea6d613b40f3456d54df6bac58",
    "bytes": 2963907,
    "folder": "base",
    "title": "Dark Forces II Kyle Katarn with Jacket",
    "author": "GPChannel",
    "description": "Put Kyle back in his Dark Forces II jacket with the version made specifically for Jedi Outcast.",
    "year": 2017
  },
  {
    "slug": "jk2-ultimateweapons-for-jk2",
    "url": "https://jkhub.org/files/file/2322-ultimateweapons-for-jk2/",
    "sha256": "dc96c2a38fdc4ac3306dec0adbe797dd7132a75f697a2e2cccc1a3c163db0143",
    "bytes": 16844263,
    "folder": "base",
    "title": "UltimateWeapons for JK2",
    "author": "Kahn D'halaine",
    "description": "Give the armory a once-over with the core Outcast weapon pack. We skip the optional weapon overrides and low-quality effects variant.",
    "year": 2008
  },
  {
    "slug": "jk2-hq-levelshots-for-jk2",
    "url": "https://jkhub.org/files/file/1681-hq-levelshots-for-jk2/",
    "sha256": "e8b1fbed2f98836d4a14cd0273c3006d1883d3eace2cebec70d7145b553b1693",
    "bytes": 11089576,
    "folder": "base",
    "title": "HQ Levelshots for JK2",
    "author": "Circa",
    "description": "Same camera angles, cleaner loading screens. This changes the pictures you see between levels and leaves the playable maps alone.",
    "year": 2013
  },
  {
    "slug": "jk2-jk-ii-fx-mod",
    "url": "https://jkhub.org/files/file/3973-jk-ii-fx-mod/",
    "sha256": "65ad52550814018d5ec2232ad029acd2b5b82297845217dc4999eccb40ea4765",
    "bytes": 51430870,
    "folder": "base",
    "title": "JK II FX Mod",
    "author": "H3llBaron",
    "description": "Refresh the effects in Jedi Outcast with the main FX pack. The optional widescreen executable and DLL stay out of your game folder.",
    "year": 2024
  },
  {
    "slug": "jk2-jk2-enhanced-texture-pack",
    "url": "https://jkhub.org/files/file/4084-jk2-enhanced-texture-pack/",
    "sha256": "25bdac7be8fb6e1f517c21cfe7129e66205daa59f601f563002b0657f1575a2a",
    "bytes": 2949112792,
    "folder": "base",
    "title": "JK2 Enhanced Texture Pack",
    "author": "Hirmanator",
    "description": "Three large texture packs cover locations from Kejim to Bespin and Yavin. The sharper surfaces are easiest to spot when you stop long enough to look at the walls.",
    "year": 2023
  }
];

/** When this batch was added (commit b959599), for "Newest Mods" ordering. */
const ADDED_AT = "2026-12-17T06:33:06.000Z";

const campaigns = new Set(["jk2-the-dark-alliance", "jk2-nemesis-of-katarn", "jk2-a-plot-is-brewing-in-the-outer-rim"]);
export const outcastCampaigns = packages.filter(p => campaigns.has(p.slug));
export const jediOutcastMods: ModSeed[] = packages.filter(p => !campaigns.has(p.slug)).map(p => ({
  slug: p.slug, title: p.title, baseGameSlug: "star-wars-jedi-knight-ii",
  developerSlug: p.author.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
  tagline: p.description.split(". ")[0].slice(0,145),
  description: p.description,
  longDescription: p.description + "\n\nCreated by " + p.author + ".",
  whatItChanges: p.description,
  compatibility: "Requires Jedi Knight II: Jedi Outcast on Windows. " +
    (p.folder === "base" ? "Loads alongside other base packs. Avoid overlapping replacements." :
      "Launch from Mods to load this mission separately from the original campaign."),
  license: "Community mod. See the author's readme for terms.",
  releaseYear: p.year, sizeMB: Math.ceil(p.bytes / 1048576),
  website: p.url, directUrl: p.url, downloadKind: "direct-zip",
  archiveSha256: p.sha256, installRelativePath: "GameData/" + p.folder,
  platforms: ["Windows"], managedBy: "admin", published: true,
  addedAt: ADDED_AT,
}));
