import {describe,expect,it} from "vitest";
import {coerceSettingValues,getServerSettingProfile} from "./settings";
import {gameRulePresets} from "./gameRulePresets";
import {serverCommandChoices} from "./commandCatalog";

describe("Game-specific presets",()=>{
  for(const slug of ["fistful-of-frags","no-more-room-in-hell","star-wars-jedi-knight-ii","valheim","project-zomboid","rust","palworld","ark-survival-evolved","ark-survival-ascended","minecraft-java","minecraft-bedrock"]){
    it(slug+" accepts the full preset without touching identity or allocation",()=>{
      const entries=gameRulePresets(slug);
      expect(entries.length).toBeGreaterThan(0);
      for(const {values} of entries){
        expect(coerceSettingValues(slug,values)).toMatchObject({values,rejected:[]});
        for(const key of ["password","maxPlayers","allowedPlayers","map"])expect(values).not.toHaveProperty(key);
      }
    });
  }
  it("keeps Source actions and player identity formats scoped",()=>{
    const fof=serverCommandChoices("rcon-source","fistful-of-frags");
    expect(fof.some(d=>d.command==="fof_sv_force_weapons_list")).toBe(true);
    expect(fof.some(d=>d.command==="sv_wave_max")).toBe(false);
    expect(serverCommandChoices("rcon-source","no-more-room-in-hell").some(d=>d.command==="sv_wave_max")).toBe(true);
    expect(getServerSettingProfile("minecraft","bedrock")?.slug).toBe("minecraft-bedrock");
    expect(coerceSettingValues("minecraft-java",{allowedPlayers:"Steve"}).rejected).toHaveLength(1);
    expect(coerceSettingValues("minecraft-bedrock",{allowedPlayers:"Steve,Alex"}).rejected).toHaveLength(0);
  });
});
