// Offline command. Keep the checked import path identical to operator rehearsals.
import { z } from "zod";
import { runCampaignCheck } from "./campaign-review";

runCampaignCheck(process.argv.slice(2)).then(result => {
  console.log(JSON.stringify(result));
}).catch(error=>{
  console.error(error instanceof z.ZodError ? "Invalid fields: "+error.issues.map(i=>i.path.join(".")).join(", ") :
    error instanceof SyntaxError ? "Invalid JSON" : error.message);
  process.exitCode=1;
});
