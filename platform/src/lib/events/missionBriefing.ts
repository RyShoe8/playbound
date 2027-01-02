import {routeFor} from "./campaignRoutes";
import {routeChapters} from "./coopPreview";
import {seriesBriefing,seriesEnding} from "./campaignStories";
import {duelBriefing,duelEnding} from "./campaignDuelStories";
import {duelForKey} from "../../../public/library-owned/duelStories.mjs";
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
    story: "At dawn a dispatch rider walked into the aid station at Oasis with a broken collarbone and a very particular request. Would the doctor please cut off his boots and leave his jacket alone? The doctor obliged. The corporal who took the jacket away to mend it found a firing order stitched into the lining.\n\nIt gives the exact minute a column of Allied tanks will come round the bend below the Old City. From the road you can see the north gun. The south gun is tucked behind the houses, trained on the spot where the drivers will try to turn back. Somebody has been out there with a measuring tape.\n\nThe fight starts at the flag. Whoever holds it gets fresh men into the city faster. Once the wall goes, listen for the call from each gun pit. The Allies need both guns blown before the column arrives. The Axis can let half the city fall and still spring the ambush with one.",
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
    story: "Our clerk held the envelope over his desk lamp and a stretch of coastline appeared in the paper. He recognized the headland at once. He used to take his wife fishing there, back when the biggest thing on the cliff was a café. There’s a coastal battery on the foundations now.\n\nAt first light the gun crew will take a set of coordinates over the wire. We got a look at the order. It carries the signature of an officer who spent last night playing cards in this office. He was sitting on my left.\n\nThe Allies have to build a way up from the beach and get dynamite into the control room. The Axis can buy time by bringing down the ramp, but someone had better stay inside. From the gun deck you can see ten miles out to sea and very little of the man coming up the back stairs.",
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
    story: "The officer recognized the signature after all. He’d put it on a cheque six months ago. Our clerk followed the cheque to a bank in town, where the night manager has booked two crates of gold for collection. The entry in the ledger reads “clerical expenses.”\n\nThe bank faces a square covered by a stolen Allied tank. Get that tank running and it can knock the doors off the vault for us. There’s a truck waiting down the street, close enough to hear the shot and far enough away to make carrying a crate an unpleasant business.\n\nThe Allies need both crates aboard and an escort all the way out of town. For the Axis, the best chance may come after the vault is empty. A barrier across a narrow street can keep a fortune sitting in plain sight until the clock runs out.",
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
    story: "The bank stamped our receipt at 06:17. A listening post on the ridge reported the exact amount three minutes earlier. I asked the operator to check his watch. He put the time signal through to my headphones and waited for an apology.\n\nTwo radar sets are working above the valley. In this rain you can hear the dishes turning long before you see them. Intelligence wants a component from each set so they can work out how the traffic is getting through. They’ve sent one truck and a driver who insists he knows a shortcut.\n\nThe Allies must bring both parts down to the truck. A dropped part goes straight back to its dish if an Axis soldier reaches it first. Watch the paths downhill. A squad can take the whole ridge and lose the job in the last few yards.",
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
    story: "We finally heard the whole transmission. A truck is due at the depot across the river to collect enough fuel to keep a division moving. The signature on the delivery slip belongs to the dispatch rider from Oasis. I rang the aid station. His bed was empty, his boots were still under it and somebody had fetched him a clean jacket.\n\nThe bridge is out. Allied Engineers will have to put it back together under fire, then keep the tank moving through the tunnel until it can open the depot. The engine carries a long way over the water. The Axis will know exactly when to fall back to the yard.\n\nInside the wire it comes down to one charge at the fuel dump. The Allies have to keep it ticking and the Axis have to get a pair of pliers to it. If you spot that truck, take a look at the passenger seat. We’re still missing a mailbag.",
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
    title:"The night shift",story: "At 02:10 the signalman at Blitz rang headquarters to ask permission to clear a freight train through the pass. The desk officer told him the line had closed nine years ago. The signalman held the receiver out of the window until the last wagon went by.\n\nThe train left two commanders racing to establish a base along the route. Deploy on open ground and get a refinery working while your first scout checks the three oil derricks. The middle one will pay for a great deal of armor, provided your Engineer survives the walk.\n\nKeep an eye on the road home from the ore field. A commander who sends everything to the center may come back to find an empty refinery. Break the rival base to take Blitz. Our people will follow the train.",
    afterWin:"",afterLoss:"",
    goal:"Build a working base and defeat the other commander.",
    steps:["Find your mobile construction vehicle. Deploy it on open ground and use the construction yard to put up a power plant.",
      "Build a barracks and an ore refinery. Give the harvester a clear path to the ore and send a cheap scout toward the middle.",
      "Blitz has three oil derricks. The center one is tempting. Scout it before risking an Engineer, then build vehicles and push toward the enemy base."],
    tip:"Spend the first load of ore. Money in the bank won’t protect a harvester."
  },
  {
    title:"The empty siding",story: "The night train ran straight through Sidestep without stopping. In the signal box we found a second timetable folded into the lamp housing. The driver has drawn a route around the fighting in blue pencil. There’s a thumbprint in the margin, still wet with engine oil.\n\nYou’re rebuilding from a single construction vehicle. Send scouts to opposite corners while the refinery goes up. The northwest and southeast derricks are far enough apart that a commander trying to hold both can spend the entire battle on the road.\n\nSecure the income you can defend. When armor appears on one flank, find out what it left behind on the other. The duel ends at the enemy base.",
    afterWin:"You won at Blitz. The train left before anyone could put a guard on it.",
    afterLoss:"Blitz cost you the line. The driver has offered us a way around.",
    goal:"Scout both flanks and break the opposing base.",
    steps:["Get power, infantry and a refinery going again. Your campaign score carries over. Your buildings start fresh.",
      "The oil derricks are in the northwest and southeast corners. Scout both. Send an Engineer with cover to the safer one.",
      "Keep defenders by the ore. Show a small force on one approach and attack from another when the other commander moves."],
    tip:"Watch the minimap while building. The first thing to disappear on a quiet flank is usually the scout."
  },
  {
    title:"Short weight",story: "The shipping office at Ore Lord swears it dispatched forty loaded cars. The weighbridge clerk swears only twenty went past him. Both men have offered to resign if the other one goes first. Our driver has circled a second refinery on the map.\n\nThere’s barely a diagonal between the two bases here and no oil derrick to cover a shortfall. Put your first refinery close to the ore. Send a scout across early enough to see where the other commander’s harvesters turn for home.\n\nA small raiding party can pull half an army off the production line. Keep your own trucks moving and use the opening to hit the buildings replacing the enemy’s losses. We’ll settle the paperwork once the shooting stops.",
    afterWin:"You took Sidestep. We’ve got the shipping papers.",
    afterLoss:"Sidestep went against you. The mine kept a carbon copy.",
    goal:"Keep ore coming in and take down the rival base.",
    steps:["Ore Lord is tight. The starting positions face each other across a diagonal. Scout early and keep the first refinery near ore.",
      "There are no oil derricks here. Watch for idle harvesters or long queues. Put the next refinery closer to fresh ore.",
      "Send a small group after the opposing ore route. When defenders turn back, bring your main force against production buildings."],
    tip:"If both armies lose the same number of tanks, the commander still mining usually replaces them first."
  },
  {
    title:"A line in the sand",story: "Twenty empty cars are baking on a siding in the desert. There’s an oil slick under the last axle and a row of small footprints leading away from the doors. The stationmaster says he’s seen no passengers. He’s also just ordered breakfast for two hundred.\n\nBehind the Veil puts you and your opponent near opposite corners. Four oil derricks lie between you. Scout the outer approaches before you commit to the two in the middle, where even a modest force can look like the start of a major offensive.\n\nPick a route you can supply and leave a reserve by the refineries. When you find the gap in the opposing line, drive through to the base. The stationmaster has agreed to tell us where the breakfast went.",
    afterWin:"You secured Ore Lord. A shipping clerk gave us a set of coordinates.",
    afterLoss:"You lost Ore Lord. A clerk traded the coordinates for a seat on the last train.",
    goal:"Find the exposed flank and defeat the opposing commander.",
    steps:["On Behind the Veil the bases start near opposite corners, northwest and southeast. Send a scout wide before committing vehicles.",
      "Look for four oil derricks around the middle of the map, two near the center and two near the north and south edges. Pick one you can defend.",
      "Check the edge routes again. Keep a reserve near your refineries while the main force presses the weaker side."],
    tip:"An oil derrick pays for holding ground. It won’t win the match by itself."
  },
  {
    title:"The last train north",story: "The driver finally called in. He’s been moving families out of the towns above the pass under a freight number. The missing twenty cars carried the last of them to the desert. Tonight he’s taking the empty train back for the railway crews who stayed behind to keep the signals lit.\n\nAt Pitfight one base starts north and the other south. A gem field sits squarely between them, rich enough to turn a skirmish into an armored column in a hurry. Scout the sides before you risk a harvester in the middle.\n\nKeep a second source of ore running and protect the construction yard through the first exchange. This is the last duel. Defeat the opposing commander and we can give the driver an answer before he reaches the pass.",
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
  const route=routeFor(c.template.key);
  if(route){
    if(!chapter)return;
    const seat=c.players.findIndex(p=>p.id===viewer);
    const setup=route.slug==="mindustry"?"Enter /pb with your private code. The sector starts when both engineers are connected.":
      route.slug==="freedoom"?"Join through PlayBound with Zandronum. Keep both players in the level through the exit and intermission.":
      route.slug==="hurry-curry"?"Join through PlayBound and accept the controls screen. The shift starts once both cooks are in the kitchen.":
      "Install "+route.story.requires.join(" and ")+". The leader hosts the multiplayer campaign in this lobby with PlayBound tracking enabled. Take one human side each. Save the next scenario before leaving.";
    const briefing=routeChapters(route.story,setup,c.players.map(p=>p.name))[i].sides[Math.max(0,seat)];
    return {...briefing,story:route.story.chapters[i].scene+"\n\n"+chapter.briefing};
  }
  if(duelForKey(c.template.key))return duelBriefing(c,viewer);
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
    rule:et?"Squads switch sides each mission. The objective decides the winner.":"Win the Red Alert match to win the mission. The train is part of the story.",
  };
}

export function closingDispatch(c:Campaign,viewer?:string|null){
  if(routeFor(c.template.key))return c.next===c.chapters.length ?
    c.players.map(p=>p.name).join(", ")+" cleared "+c.chapters[c.next-1].name+". All three objectives are complete.":undefined;
  if(duelForKey(c.template.key))return duelEnding(c,viewer);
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
