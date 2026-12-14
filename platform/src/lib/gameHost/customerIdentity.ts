export function customerIdentityProfile(recipe: string) {
  switch (recipe) {
    case "re-volt-rvgl": return "re-volt-rvgl-unix-v1";
    case "arma-cold-war-assault-remastered": return "arma-cold-war-assault-remastered-unix-v1";
    case "factorio": return "factorio-unix-v1";
    case "counter-strike-2": return "counter-strike-2-unix-v1";
    default: return undefined;
  }
}
