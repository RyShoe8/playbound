import {seriesBriefing,seriesEnding} from "./campaignStories";
import type { Campaign } from "./campaign";
import {campaignTemplate} from "./campaignTemplates";
import callsigns from "../../../game-host/campaignSquads.json";

// Narrative cues never become scoring rules. The only source of a campaign
// win is the accepted match record. No guesses about a player's class or spawn.
type Orders={goal:string;steps:[string,string,string];tip:string};
type Chapter={title:string;story:string;afterWin:string;afterLoss:string};
type Signal=Chapter&{attack:Orders;defend:Orders};
type Rail=Chapter&Orders;

const signals:Signal[]=[
  {
    title:"Return to sender",
    story:"The courier got six miles on a flat tire and another twenty yards on foot. We found a letter sewn into his coat. It was addressed to a gun crew in the old city. Strange thing is, there are two gun crews.",
    afterWin:"",afterLoss:"",
    attack:{
      goal:"Destroy both anti-tank guns before time runs out.",
      steps:["Pick Engineer in the Limbo menu. Open the command map and find the Old City flag. Taking it gives the squad a closer spawn.",
        "Bring dynamite to the Old City wall. Drop a charge against it, then hold fire with your pliers out until the charge is armed. Get clear and cover it.",
        "Find the north and south guns. Repeat the drill at each gun. The first explosion only gets you halfway home."],
      tip:"Stay within sight of your charge. An enemy Engineer can defuse it right up to the last few seconds."
    },
    defend:{
      goal:"Keep at least one of the two guns intact until the clock expires.",
      steps:["Start as Engineer. Locate the Old City flag and the north and south guns on your command map.",
        "Contest the flag, then pull back when the wall goes. Keep a route open to each gun. Listen for a dynamite announcement.",
        "Stand over the charge with your pliers and hold fire to disarm it. If one gun goes, move everyone to the other."],
      tip:"A fight at the flag is only useful while it buys the guns time. Leave as soon as you hear a plant."
    }
  },
  {
    title:"The gun on the cliff",
    story:"Hold the envelope up to a lamp and the watermark turns into a coastline. Someone’s been mailing firing coordinates to the big gun above the beach. The next entry is due at dawn. It’s in your handwriting.",
    afterWin:"You won the fight at Oasis. The letter got out anyway.",
    afterLoss:"Oasis went to the other squad. Our clerk kept the envelope.",
    attack:{
      goal:"Blow the gun controls inside the bunker.",
      steps:["Bring an Engineer to the construction marker on the beach. Hold fire with the pliers to build the assault ramp.",
        "Get through the front entrance while the ramp is up. Follow the objective marker to the gun controls inside the battery.",
        "Lay dynamite by the controls, arm it with the pliers and watch the doors until it blows."],
      tip:"The barrel makes a lovely landmark. Save the dynamite for the control equipment inside."
    },
    defend:{
      goal:"Keep the gun controls working until time expires.",
      steps:["Locate the controls first. Learn the short route from your spawn before heading outside.",
        "Watch the top of the assault ramp. A Covert Ops player can use a satchel charge to take the ramp down.",
        "Keep an Engineer within running distance of the controls. When you hear a plant, clear the room and defuse with the pliers."],
      tip:"A quiet beach can mean someone is already behind you. Check the rear entrance."
    }
  },
  {
    title:"Payment on delivery",
    story:"The forged orders came from a bank. According to the ledger, the price of one artillery strike is two crates of gold. The manager has helpfully parked a truck outside.",
    afterWin:"Your work at the battery bought us time to follow the money.",
    afterLoss:"We lost the battery. We still have the signature on the orders.",
    attack:{
      goal:"Get both gold crates onto the truck and escort it out of town.",
      steps:["Repair the tank with Engineer pliers. Walk alongside to move it. Clear tank barriers with armed dynamite and repair the tank if it stops.",
        "Once the tank opens the bank, run over a crate to take it. Touch the getaway truck to deliver it. Go back for the second.",
        "Stay with the loaded truck. Repair it when damaged and blow any truck barriers blocking the escape."],
      tip:"Two crates on the truck means the loud part starts. Somebody still has to walk it home."
    },
    defend:{
      goal:"Stop the loaded truck from escaping before time runs out.",
      steps:["Slow the tank. Build the marked barriers with Engineer pliers and protect them from demolition.",
        "Once the bank opens, cover the route to the truck. Touch dropped gold to send it back to the vault.",
        "If both crates make it out, fall back to the truck barriers. Rebuild them and keep the escort away from the vehicle."],
      tip:"An empty bank is still a winnable round. Check the truck route before making a last stand."
    }
  },
  {
    title:"Someone is listening",
    story:"There’s a receipt stamped three minutes before the bank opened. Someone up on the ridge knew the route in advance. Two radar dishes are turning in the rain. We want a look at what’s inside.",
    afterWin:"You took Gold Rush. Somebody on the ridge was keeping score too.",
    afterLoss:"Gold Rush belongs to the other squad. A soggy receipt is all we brought back.",
    attack:{
      goal:"Deliver both radar parts to the waiting truck.",
      steps:["As Engineer, open the main entrance with dynamite or use the side approach. Check the command map for the two radar sites.",
        "Touch a radar part to carry it. Take it back to the truck. A teammate can recover it if you fall.",
        "Check which part is still out there. Escort the second carrier home or make the run yourself."],
      tip:"A defender touching a dropped part sends it back. Cover your carrier from a few steps behind."
    },
    defend:{
      goal:"Keep at least one radar part from reaching the truck.",
      steps:["Find both dishes on your command map. Watch the side approach as well as the main entrance.",
        "When a part disappears, cut across to the truck route. Touch the dropped part to return it.",
        "A delivered part stays delivered. If one gets through, shift your defense to the remaining dish and its escape route."],
      tip:"The carrier has to come back downhill. Save enough sprint to get ahead of them."
    }
  },
  {
    title:"The last address",
    story:"The last message is a delivery order for an entire depot’s worth of fuel. The driver’s signature is on the bottom. It belongs to the courier we found at Oasis. There’s a truck warming up across the river.",
    afterWin:"The ridge was yours. Our radio operator finally heard the whole message.",
    afterLoss:"We lost the ridge. Our operator caught six words before the signal died.",
    attack:{
      goal:"Destroy the fuel dump inside the depot.",
      steps:["Start as Engineer, repair the tank and build the bridge with your pliers. Stay close to escort the tank across.",
        "Keep the tank moving through the tunnel to breach the depot. Repair it whenever it goes down.",
        "Get inside the perimeter. Clear a fence if necessary, then plant and arm dynamite at the fuel dump. Guard the charge."],
      tip:"The tank opens the way. An Engineer has to finish the job at the fuel tanks."
    },
    defend:{
      goal:"Protect the fuel dump until the timer reaches zero.",
      steps:["Contest the bridge and delay tank repairs. Make the escorts spend time on every crossing.",
        "Fall back before the tank reaches the depot. Rebuild the fuel dump defenses with pliers and watch the team doors.",
        "Keep an Engineer near the fuel tanks. Clear a planted charge with your pliers before chasing the next attacker."],
      tip:"A stolen uniform can get an enemy through a team door. Don’t wait for the gate to blow before checking the yard."
    }
  }
];

const rail:Rail[]=[
  {
    title:"The night shift",story:"At 02:10 a freight train rolled out of the pass. Its driver handed us a timetable for a line that closed nine years ago. The next train is carrying an entire division’s winter supply.",
    afterWin:"",afterLoss:"",
    goal:"Build a working base and defeat the other commander.",
    steps:["Find your mobile construction vehicle. Deploy it on open ground and use the construction yard to put up a power plant.",
      "Build a barracks and an ore refinery. Give the harvester a clear path to the ore and send a cheap scout toward the middle.",
      "Blitz has three oil derricks. The center one is tempting. Scout it before risking an Engineer, then build vehicles and push toward the enemy base."],
    tip:"Spend the first load of ore. Money in the bank won’t protect a harvester."
  },
  {
    title:"The empty siding",story:"A lamp swings in the signal box. The driver has left a second timetable under it. This one sends the freight around the fighting. Someone has thought of everything except the tracks in the snow.",
    afterWin:"You won at Blitz. The train left before anyone could put a guard on it.",
    afterLoss:"Blitz cost you the line. The driver has offered us a way around.",
    goal:"Scout both flanks and break the opposing base.",
    steps:["Get power, infantry and a refinery going again. Your campaign score carries over. Your buildings start fresh.",
      "The oil derricks are in the northwest and southeast corners. Scout both. Send an Engineer with cover to the safer one.",
      "Keep defenders by the ore. Show a small force on one approach and attack from another when the other commander moves."],
    tip:"Watch the minimap while building. The first thing to disappear on a quiet flank is usually the scout."
  },
  {
    title:"Short weight",story:"The mine claims it shipped forty cars of ore. The weighbridge says twenty. Our driver has circled the name of a second refinery and added a small, deeply unhelpful question mark.",
    afterWin:"You took Sidestep. We’ve got the shipping papers.",
    afterLoss:"Sidestep went against you. The mine kept a carbon copy.",
    goal:"Keep ore coming in and take down the rival base.",
    steps:["Ore Lord is tight. The starting positions face each other across a diagonal. Scout early and keep the first refinery near ore.",
      "There are no oil derricks here. Watch for idle harvesters or long queues. Put the next refinery closer to fresh ore.",
      "Send a small group after the opposing ore route. When defenders turn back, bring your main force against production buildings."],
    tip:"If both armies lose the same number of tanks, the commander still mining usually replaces them first."
  },
  {
    title:"A line in the sand",story:"Twenty missing freight cars have turned up in the desert. All empty. The rails are still warm and there’s a fresh oil stain at the junction. Someone has put a lot of effort into making us look the wrong way.",
    afterWin:"You secured Ore Lord. A shipping clerk gave us a set of coordinates.",
    afterLoss:"You lost Ore Lord. A clerk traded the coordinates for a seat on the last train.",
    goal:"Find the exposed flank and defeat the opposing commander.",
    steps:["On Behind the Veil the bases start near opposite corners, northwest and southeast. Send a scout wide before committing vehicles.",
      "Look for four oil derricks around the middle of the map, two near the center and two near the north and south edges. Pick one you can defend.",
      "Check the edge routes again. Keep a reserve near your refineries while the main force presses the weaker side."],
    tip:"An oil derrick pays for holding ground. It won’t win the match by itself."
  },
  {
    title:"The last train north",story:"All forty cars are accounted for. The missing twenty are full of people from the towns up the line. The driver has been running an evacuation under a freight number. One last crossing, then he can turn the lights on.",
    afterWin:"You took the desert junction and found the driver’s last message.",
    afterLoss:"The junction is gone. The driver got one last message through.",
    goal:"Hold your economy together and win the final duel.",
    steps:["Pitfight starts one commander north and one south. Scout down the middle, then check the route around each side.",
      "There’s a gem mine dead center. Secure the approach before driving a harvester into it. Keep mining at home while you fight.",
      "Replace losses, protect your construction yard and push through to the other base. Keep going until the game declares the winner."],
    tip:"The richest ground on the map is exactly where the other commander expects you."
  }
];

export function missionBriefing(c:Campaign,viewer?:string|null){
  const i=c.next;
  const chapter=c.chapters[i];
  const et=c.template.key==="dead-letter";
  if((!et&&c.template.key!=="northline-duel")||c.template.version!==1)return seriesBriefing(c,viewer);
  const me=c.players.find(p=>p.id===viewer&&!p.bot);
  const rival=c.players.find(p=>!p.bot&&p.team!==me?.team);
  const team=me?.team;
  const allies=c.players.filter(p=>p!==me&&p.team===team);
  const address=me?(et?me.name:"Commander "+me.name):"Operations";
  const previous=c.chapters[i-1]?.evidence;
  const won=previous?.winner&&previous.winner===team;
  if(!chapter)return;
  const scene=et?signals[i]:rail[i];
  if(!scene)return;
  const line=previous?.winner?(team?(won?scene.afterWin:scene.afterLoss):
    previous.winner+" won "+c.chapters[i-1].name+"."):"";
  const attack=c.players[i%2].team;
  const defend=c.players[1-i%2].team;
  const botNames=allies.filter(p=>p.bot).map(p=>botName(c,p.id));
  const mates=allies.map(p=>p.bot?botName(c,p.id):p.name);
  const unit=mates.length?mates.join(" and ")+(mates.length===1?" is":" are")+" on your radio.":"";
  const contact=et?unit:(me&&rival?"You’re up against "+rival.name+".":"");
  const defaults=campaignTemplate(c.gameSlug,c.editionSlug,c.template).chapters[i];
  const orders=et?[
    {team:attack,role:"Allies · Attack",...signals[i].attack},
    {team:defend,role:"Axis · Defend",...signals[i].defend}
  ].filter(o=>!team||o.team===team):[{team:team||"Both commanders",role:"Red Alert · 1v1",
    goal:rail[i].goal,steps:rail[i].steps,tip:rail[i].tip}];
  const radio=et?"Signals office":"Northline dispatch";
  return {
    title:scene.title,chapter:i+1,art:et?"dead-letter":"northline",
    sender:radio,recipient:address,
    lead:[line,contact].filter(Boolean).join(" "),
    story:scene.story,
    note:chapter.briefing!==defaults.briefing?chapter.briefing:undefined,
    voice:botNames.length?botNames[i%botNames.length]:undefined,
    orders,
    rule:et?"Squads switch sides each map. The objective decides the winner.":"Win the Red Alert match to take the map. The train is part of the story.",
  };
}

export function closingDispatch(c:Campaign,viewer?:string|null){
  if(c.chapters.length===3)return seriesEnding(c,viewer);
  if(c.next!==5||c.chapters.length!==5||!["dead-letter","northline-duel"].includes(c.template.key))return;
  const player=c.players.find(p=>p.id===viewer&&!p.bot);
  const last=c.chapters[4].evidence;
  if(!last?.winner)return;
  const et=c.template.key==="dead-letter";
  const attacker=c.players[0].team===last.winner;
  const ending=et?(attacker?"The depot went up just before the truck reached the gate.":"The depot held. The truck rolled out at dawn.")+
    " Inside the cab we found a sack of letters, all addressed to the same two squads. Someone was selling orders to both sides.":
    "The last train crossed the pass at first light. The driver left his timetable at the station. Under tomorrow’s departures he’d written a single word. Home.";
  return (player?player.name+", this is the last transmission. ":"")+ending;
}

export function botName(c:Campaign,id:string){
  return callsigns[c.players.findIndex(p=>p.id===id)];
}
