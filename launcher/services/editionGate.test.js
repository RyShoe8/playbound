const {test}=require("node:test");
const assert=require("node:assert/strict");
const {assertReady,needsBase}=require("./editionGate");
const ed={gameTitle:"Example",editionSlug:"extended",editionType:"community",isDefault:true};
test("a recommended edition requires a playable original",()=>{
  for(const row of [{pending:true},{editionSlug:"official",exe:""},{editionSlug:"another",exe:"other.exe"},{editionSlug:"extended",exe:"self.exe"}])
    assert.throws(()=>assertReady(ed,[row]),/Install Example first/);
  assertReady(ed,[{editionSlug:"official",exe:"game.exe"}]);
  assertReady({...ed,baseEditionSlugs:["classic"]},[{editionSlug:"classic",exe:"game.exe"}]);
});
test("standalone, original and browser clients can install independently",()=>{
  for(const fields of [{isStandalone:true},{virtual:true},{editionType:"official"},{installMethod:"browser"}])
    assertReady({...ed,...fields},[]);
  assert.ok(needsBase({...ed,isStandalone:true,installConfig:{playbound_installer:{requiresBaseDir:true}}}));
});
