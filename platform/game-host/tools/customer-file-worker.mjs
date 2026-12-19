import fs from "node:fs";
import { manageIsolatedDedicatedFiles } from "./dedicatedFiles.js";
try {
  const input = fs.readFileSync(0,"utf8");
  if (Buffer.byteLength(input) > 4 * 1024 ** 2 + 4096) throw Error("Request exceeds limit");
  const body=JSON.parse(input);
  const [id,game]=process.argv.slice(2);
  let result;
  if(body.action==="ark-companion"){
    if(game!=="ark-survival-evolved"||!/^[a-f0-9]{24}$/.test(id))throw Error("Invalid world");
    const {companion}=await import("./ark-companion.mjs");
    result=companion("/var/lib/playbound-customer-runtime/"+id+"/data/ShooterGame/Saved/SavedArks");
  }else result=manageIsolatedDedicatedFiles(id,game,body);
  process.stdout.write(JSON.stringify({ok:true,result}));
} catch (error) {
  process.stdout.write(JSON.stringify({ok:false,error:error?.code ? "The file operation could not complete." : String(error?.message || "File operation failed")}));
}
