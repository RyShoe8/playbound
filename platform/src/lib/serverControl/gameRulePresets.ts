import type {ServerSettingValues} from "./settings";

type Preset={name:string;values:ServerSettingValues};
const arkPresets:Preset[]=[
  {name:"Small tribe",values:{HarvestAmountMultiplier:"3",XPMultiplier:"3",TamingSpeedMultiplier:"5",breeding:"10",ServerPVE:"True",ShowMapPlayerLocation:"True"}},
  {name:"Official creatures",values:{difficulty:"official",HarvestAmountMultiplier:"2",XPMultiplier:"2",TamingSpeedMultiplier:"3",breeding:"3"}},
];
const presets:Record<string,Preset[]>={
  "fistful-of-frags":[
    {name:"Colt Navy shootout",values:{fof_sv_currentmode:1,loadout:"weapon_coltnavy",fof_sv_weapon_drop:3}},
    {name:"Balanced teamplay",values:{fof_sv_currentmode:2,loadout:"standard",fof_sv_weaponmenu:1,fof_sv_teambalance_allowed:1,fof_sv_weapon_drop:0}},
  ],
  "no-more-room-in-hell":[
    {name:"Survival · short",values:{sv_difficulty:"casual",sv_wave_max:5,sv_wave_cooldown:30}},
    {name:"Survival · endurance",values:{sv_difficulty:"nightmare",sv_wave_max:20,sv_wave_cooldown:5}},
    {name:"Classic",values:{sv_difficulty:"classic",sv_wave_max:0,sv_wave_cooldown:15,sv_wave_skip_count:5}},
  ],
  "star-wars-jedi-knight-ii":[
    {name:"Sabers · no Force",values:{g_duelWeaponDisable:65531,g_weaponDisable:65531,g_saberLocking:1,g_forcePowerDisable:32767}},
    {name:"Sabers · full Force",values:{g_duelWeaponDisable:65531,g_weaponDisable:65531,g_saberLocking:1,g_forcePowerDisable:0}},
    {name:"All weapons",values:{g_duelWeaponDisable:0,g_weaponDisable:0,g_forcePowerDisable:0}},
  ],
  valheim:[
    {name:"Builder",values:{combat:"easy",raids:"none",resources:"muchmore"}},
    {name:"Harsh survival",values:{combat:"hard",raids:"more",resources:"less"}},
  ],
  "project-zomboid":[
    {name:"Co-op settlement",values:{population:"low",dayLength:"long",PVP:"false",PauseEmpty:"true",PlayerSafehouse:"true"}},
    {name:"Dense hordes",values:{population:"high",dayLength:"normal",PauseEmpty:"true"}},
  ],
  rust:[
    {name:"Friends only",values:{pve:"true",decay:"0.25",radiation:"true"}},
    {name:"Building without decay",values:{pve:"true",decay:"0",radiation:"false",instantCraft:"true"}},
    {name:"Normal Rust",values:{pve:"false",decay:"1",radiation:"true",instantCraft:"false",teamSize:"8"}},
  ],
  palworld:[
    {name:"Relaxed",values:{ExpRate:"2",PalCaptureRate:"1.5",CollectionDropRate:"2",PlayerStomachDecreaceRate:"0.5",PalEggDefaultHatchingTime:"1",DeathPenalty:"None",bEnableInvaderEnemy:"False"}},
    {name:"Quick progress",values:{ExpRate:"3",PalCaptureRate:"1.5",CollectionDropRate:"3",WorkSpeedRate:"2",PalEggDefaultHatchingTime:"0",DeathPenalty:"Item"}},
  ],
  "ark-survival-evolved":arkPresets,
  "ark-survival-ascended":arkPresets,
  "minecraft-java":[
    {name:"Peaceful building",values:{gamemode:"creative",difficulty:"peaceful",pvp:false,"spawn-monsters":false}},
    {name:"Survival co-op",values:{gamemode:"survival",difficulty:"normal",pvp:false,"spawn-monsters":true}},
  ],
  "minecraft-bedrock":[
    {name:"Peaceful building",values:{gamemode:"creative",difficulty:"peaceful"}},
    {name:"Survival",values:{gamemode:"survival",difficulty:"normal"}},
  ],
};
export function gameRulePresets(slug:string):Preset[]{
  return Object.hasOwn(presets,slug)?presets[slug]:[];
}
