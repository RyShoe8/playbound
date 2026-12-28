const {test,expect,_electron}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
for(const mode of ['servers','showcase'])test('launcher party '+mode,async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'pb-party-promo-'));
  const env={...process.env,PLAYBOUND_SMOKE_ROOT:root,PLAYBOUND_SMOKE_PARTY_VERSIONS:mode};
  delete env.ELECTRON_RUN_AS_NODE;
  const app=await _electron.launch({args:[path.join(__dirname,'entry.js')],env});
  try {
    const page=await app.firstWindow();
    await expect(page.locator('#home-newest-grid')).toContainText('Smoke Fixture Game');
    await require('./openFriends')(page);
    const party=page.locator(".party-panel").filter({hasText:"Sidewinder"}).first();
    await expect(party).toContainText('Sidewinder');
    await expect(party.getByRole('button',{name:/Ready up/i})).toHaveCount(1);
    if(mode==='servers'){
      const rows=party.locator(".party-public-server-row");
      await expect(rows).toHaveCount(30);
      await expect(rows.first()).toContainText("34 ms");
      await party.locator(".party-public-server-list").evaluate(list=>{list.scrollTop=list.scrollHeight});
      await expect(rows.last()).toContainText("34 ms");
      expect(await rows.evaluateAll(list=>list.every((row,i)=>row.scrollHeight<=row.clientHeight+1&&(!i||row.getBoundingClientRect().top>=list[i-1].getBoundingClientRect().bottom)))).toBe(true);
      return;
    }
    await expect(party).toContainText("15/18 community slots free");
    await expect(party).toContainText("Crew available · Bring up to 4 more friends");
    await expect.poll(()=>party.locator(".pb-party-seats img").evaluate(img=>img.naturalWidth)).toBeGreaterThan(0);
    await page.addStyleTag({content:"#launcher-topbar,#launcher-topbar *{opacity:0!important;visibility:hidden!important} .party-panel{animation:none!important}"});
    await party.evaluate(el=>{el.style.scrollMarginTop='0px';el.scrollIntoView({block:'start',behavior:'instant'})});
    const box=await party.boundingBox(), bottom=await party.locator('.party-actions').boundingBox();
    if(process.env.PB_CAPTURE_PARTY==='1') await page.screenshot({clip:{...box,height:bottom.y+bottom.height-box.y},path:path.resolve(__dirname,'../../../platform/public/hosting-party.png')});
  } finally {await app.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:4});}
});
