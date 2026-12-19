const test=require("node:test");
const assert=require("node:assert/strict");
const {details,media}=require("./importedDetails");
const reply=data=>({ok:true,json:async()=>data});
test("exact Steam game ID and verified artwork hosts only",async()=>{
 const data=await details("custom-steam-440",{custom:true},async()=>reply({440:{data:{type:"game",steam_appid:440,
 short_description:"<b>Match</b>",developers:["Studio"],header_image:"https://shared.cloudflare.steamstatic.com/art.jpg"}}}));
 assert.equal(data.summary,"Match");
 assert.deepEqual(data.developers,["Studio"]);assert.equal(data.images.length,1);
 assert.equal(media("https://steamstatic.com.other.example/a"),null);
 assert.equal(media("file:///settings"),null);
});
test("ambiguous imports and mismatched store IDs never inherit other titles",async()=>{
 assert.equal(await details("custom-gog-51",{custom:true},async()=>reply({id:33})),null);
 const record={custom:true,title:"Demo"};
 const item={id:1,name:"Demo",type:"app"};
 assert.equal(await details("custom-folder-z",record,async()=>reply({items:[item,item]})),null);
});
test("Xbox and GOG use their own identifiers",async()=>{
 const item=await details("custom-xbox-123456abcdef",{custom:true},async()=>reply({Products:[{ProductId:"123456ABCDEF",LocalizedProperties:[{PublisherName:"Publisher"}]}]}));
 assert.deepEqual(item.publishers,["Publisher"]);
 const gog=await details("custom-gog-67",{custom:true},async()=>reply({id:67,description:{lead:"Demo"}}));
 assert.equal(gog.summary,"Demo");
});