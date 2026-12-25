const {test,expect,_electron}=require("@playwright/test");
const picture = require('./picture');
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
test("World tools keep tribe data scoped and link roster to map",async({},testInfo)=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"pb-world-"));
  const env={...process.env,PLAYBOUND_SMOKE_ROOT:root};
  delete env.ELECTRON_RUN_AS_NODE;
  const app=await _electron.launch({args:[path.join(__dirname,"entry.js")],env});
  try{
    const page=await app.firstWindow();
    await expect(page.locator("#site-account-name")).toHaveText("Smoke User");
    await page.evaluate(async()=>{
      const {renderServerManager}=await import("./views/serverManager.js");
      const d=document.createElement("dialog");d.style.width="390px";
      document.body.append(d);d.showModal();
      const id="0123456789abcdef01234567";
      const request=async(url,method,body)=>{
        if(url==="/api/hosting/servers/"+id)return {server:{id,name:"Test island",gameTitle:"ARK",gameSlug:"ark-survival-evolved",visibility:"private",slots:8},control:{permissions:["server:read_files"],files:true,capabilities:{},definitions:[],status:{status:"stopped"},role:"owner"}};
        if(url!=="/api/hosting/servers/"+id+"/files"||method!=="POST")throw Error("Unexpected operation");
        const {action}=body;
        if(action!=="world-snapshot")throw Error("Unexpected write");
        return {saved:"2026-12-08T12:00Z",warnings:[],tames:[{species:"Rex",name:"Beans",lat:43,lon:21,level:37,tribe:"Red"},{species:"Rex",name:"Pepper",lat:65,lon:53,level:20,tribe:"Blue"}],
          tribes:[{name:"Red",at:"2026-12-08T12:05Z",logs:["Beans reached level 37"]},{name:"Blue",at:"2026-12-08T12:06Z",logs:["Pepper grew up"]}]};
      };
      await renderServerManager(d,id,{request,escapeHtml:String,back:()=>{}});
    });
    const panel=page.locator("dialog[open]");
    await panel.getByRole("navigation",{name:"Server management"}).getByRole("button",{name:"World",exact:true}).click();
    await panel.getByRole("button",{name:"Dino Companion"}).click();
    await panel.getByRole("button",{name:/Pepper/}).click();
    await expect(panel.locator(".detail")).toContainText("Lat 65.0 · Lon 53.0");
    await panel.getByRole("button",{name:"Tribe log"}).click();
    await panel.getByRole("combobox").selectOption("Red");
    await expect(panel.locator(".log")).toHaveCount(1);
    await panel.screenshot(picture(testInfo.outputPath('world.png')));
    await expect(panel.locator(".log")).toContainText("Beans reached");
    expect(await panel.evaluate(d=>d.scrollWidth<=d.clientWidth+1)).toBe(true);
    await page.evaluate(async()=>{
      const {mountWorld,mountLogFilters}=await import("../../platform/public/library-owned/worldTools.mjs");
      const root=document.querySelector("dialog[open]");
      root.replaceChildren();
      const slots=Array.from({length:4},()=>document.createElement("section"));
      root.append(...slots);
      mountWorld(slots[0],"luanti",async()=>({warnings:[],events:[],markers:[{name:"Bob",group:"Players",details:[],position:"X 12 · Z 14",x:40,y:50}]}));
      mountWorld(slots[1],"factorio",async()=>({warnings:[],events:[],markers:[{name:"Small.zip",bytes:10,details:[]},{name:"Big.zip",bytes:100,details:[]}]}));
      mountLogFilters(slots[2],slots[3])(["Bob joined the game","Error: something","Saving world"]);
    });
    await expect(panel.locator(".detail")).toContainText("X 12 · Z 14");
    await expect(panel.getByText("Add map layer")).toHaveCount(0);
    await panel.getByLabel("Sort saves").selectOption("size");
    await expect(panel.locator("article").first()).toContainText("Big.zip");
    await panel.getByRole("button",{name:"Problems (1)"}).click();
    await expect(panel.locator("section").last()).toHaveText("Error: something");
    await panel.getByRole("button",{name:"Show context"}).click();
    await expect(panel.locator("section").last()).toContainText("Bob joined the game");
    await expect(panel.locator("section").last()).toContainText("› Error: something");
    await expect(panel.getByText("Save history")).toBeVisible();
    await expect(panel.getByText("Inspect saved inventory")).toHaveCount(0);
    await page.evaluate(async()=>{
      const {mountWorld}=await import("../../platform/public/library-owned/worldTools.mjs");
      const dialog=document.querySelector("dialog[open]");
      dialog.style.width="340px";
      const root=document.createElement("div");
      dialog.replaceChildren(root);
      mountWorld(root,"minecraft-java",async({player})=>{
        if(player==="list")return {players:["12345678-1234-1234-1234-123456789012"]};
        if(player)return {items:[{group:"Inventory",name:"Diamond",type:"minecraft:diamond",details:["3 items"]}]};
        return {canInspect:true,markers:[],events:[],warnings:[]};
      });
    });
    await panel.getByText("Inspect saved inventory").click();
    await panel.getByText("View items").click();
    await expect(panel.locator(".log")).toContainText("minecraft:diamond");
    await panel.screenshot(picture(testInfo.outputPath("inventory.png")));
    expect(await panel.evaluate(d=>d.scrollWidth<=d.clientWidth+1)).toBe(true);
  }finally{await app.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:4})}
});