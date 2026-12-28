import { createRequire } from "node:module";
export const ruleProfiles = createRequire(import.meta.url)("./roomRules.json");

// Only emit declared literals. Missing keys preserve the engine's existing rules.
export function roomRules(slug, settings={}) {
  const rules = {};
  if (!Object.hasOwn(ruleProfiles,slug)) return rules;
  for (const {key,options,pattern} of ruleProfiles[slug]) {
    if (!Object.hasOwn(settings,key)) continue;
    const value=settings[key];
    if (pattern) {
      if (value==="") continue;
      if (typeof value!=="string" || !new RegExp("^(?:"+pattern+")$").test(value)) throw Error("Invalid room rule: "+key);
      rules[key]=value;
      continue;
    }
    if (!options.some(o=>o.value===value)) throw Error("Invalid room rule: "+key);
    if (value!=="inherit") rules[key]=value;
  }
  return rules;
}
export function sourceCommands(slug,settings){
  if (!["fistful-of-frags","no-more-room-in-hell"].includes(slug)) return [];
  return Object.entries(roomRules(slug,settings)).flatMap(([key,value])=>{
    if(key!=="loadout")return [key+" "+value];
    return value==="standard"?["fof_sv_force_weapons 0"]:["fof_sv_force_weapons_list "+value,"fof_sv_force_weapons 1"];
  });
}
