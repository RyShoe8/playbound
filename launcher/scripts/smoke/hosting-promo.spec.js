const { test, expect, _electron } = require('@playwright/test');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

test('My Servers walks from games to a plan, and Forge and Orbit follow the same steps',async ({},testInfo)=>{
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'pb-hosting-promo-'));
  let app;
  try {
    const env = {...process.env, PLAYBOUND_SMOKE_ROOT:root, PLAYBOUND_HOSTING_PROMO:'1'};
    delete env.ELECTRON_RUN_AS_NODE;
    app = await _electron.launch({args:[path.join(__dirname,'entry.js')],env});
    const page = await app.firstWindow();
    await expect(page.locator('#site-account-name')).toHaveText('Smoke User');
    await page.locator('#site-my-servers').click();
    const flow=page.locator('.hf');
    const side=flow.locator('.hf-side');
    const tab=name=>flow.getByRole('tab',{name:new RegExp(name)});
    const pick=name=>flow.locator('.hf-card').filter({hasText:name}).locator('.hf-card-main').click();
    const players=n=>side.getByRole('button',{name:new RegExp('^'+n+' ')}).click();
    await expect(tab('Arena')).toHaveAttribute('aria-selected','true');
    await expect(flow).toContainText('2 games to choose from');
    await expect(flow).toContainText('Always on, even when you’re not');
    await flow.getByRole('button',{name:/^Strategy/}).click();
    await expect(flow.locator('.hf-card')).toHaveCount(1);
    await flow.getByRole('button',{name:/^All genres/}).click();
    // The level follows the most demanding game.
    await pick('OpenArena');
    await expect(side).toContainText('Arena Basic');
    await pick('Hedgewars');
    await expect(side).toContainText('Arena Pro');
    await expect(side).toContainText('Needed for Hedgewars');
    await players(12);
    await expect(flow.locator('.hf-place')).toContainText(/~\d+ ms/);
    await flow.locator('.hf-place').click();
    await expect(flow.locator('h2')).toHaveText('Arena Pro');
    await expect(flow.locator('.hf-price')).toContainText('$35');
    await expect(flow.locator('.hf-stats')).toContainText('2different servers at once');
    await expect(flow).toContainText('+4 spots');
    // Trying a lower level shows its price and what it leaves out.
    await flow.locator('.hf-levels [data-key="basic"]').click();
    await expect(flow.locator('.hf-price')).toContainText('$21');
    await expect(flow.locator('.hf-warn')).toContainText('doesn’t include Hedgewars');
    await flow.getByRole('button',{name:'Go back to Pro'}).click();
    await expect(flow.locator('.hf-price')).toContainText('$35');
    await flow.getByRole('button',{name:'See all 16 party games'}).click();
    await expect(flow.locator('dialog .hf-card')).toHaveCount(16);
    await flow.getByRole('button',{name:'Close'}).click();
    await flow.locator('.hf-questions > summary').click();
    await expect(flow.locator('.hf-questions details')).toHaveCount(10);
    // Chosen games carry over to the other two options.
    await tab('Forge').click();
    await expect(page.locator('[data-forge-setup]')).toBeAttached();
    await expect(side).toContainText('2 games picked');
    await players(8);
    await flow.getByLabel('CPU cores').fill('4');
    await flow.getByLabel('Memory (GB)').fill('8');
    await expect(flow.locator('.hf-checks')).toContainText('Fits');
    await flow.getByRole('button',{name:'See your plan'}).click();
    await flow.getByRole('button',{name:/3 machines/}).click();
    await expect(flow.locator('.hf-price')).toContainText('$70');
    await flow.getByRole('button',{name:'Monthly'}).click();
    await expect(flow.locator('.hf-price')).toContainText('$9.99');
    await expect(flow.locator('.hf-order')).toContainText('private pilot');
    await tab('Orbit').click();
    await players(8);
    await expect(flow.locator('.hf-place')).toHaveCount(6);
    await flow.locator('.hf-place').first().click();
    await expect(flow.locator('.hf-order')).toContainText('Billed by Amazon');
    await page.screenshot({path:testInfo.outputPath('orbit.png')});
    await flow.getByRole('button',{name:'Try the control panel'}).click();
    const demo=page.locator('[data-practice]');
    await demo.locator('nav [data-tab="Maps"]').click();
    await expect(demo).toContainText('Stormkeep');
    await demo.locator('nav [data-tab="Players"]').click();
    await expect(demo).toContainText('Sidewinder');
    await demo.screenshot({path:testInfo.outputPath('demo.png')});
  } finally {
    if(app) await app.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5});
  }
});

test('owner sees the paired machine and can use existing slots',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'pb-machine-promo-'));
  let app;
  try{
    const env={...process.env,PLAYBOUND_SMOKE_ROOT:root,PLAYBOUND_HOSTING_PROMO:'1',PLAYBOUND_SMOKE_HOSTING:'owner',PLAYBOUND_SMOKE_MACHINES:'1'};
    delete env.ELECTRON_RUN_AS_NODE;
    app=await _electron.launch({args:[path.join(__dirname,'entry.js')],env});
    const page=await app.firstWindow();
    await expect(page.locator('#site-account-name')).toHaveText('Smoke User');
    await page.locator('#site-my-servers').click();
    const license=page.locator('.pb-machines').filter({hasText:'Stripe sandbox'});
    await expect(license).toContainText('$35 USD due today');
    await license.locator('.premium-select-btn').first().click();
    await page.locator('.premium-select-item:visible').filter({hasText:'3 machines'}).click();
    await expect(license).toContainText('$70 USD due today');
    await license.locator('.premium-select-btn').last().click();
    await page.locator('.premium-select-item:visible').filter({hasText:'Monthly'}).click();
    await expect(license).toContainText('$9.99 USD due today');
    await page.locator('.pb-machines').getByText("Check status",{exact:true}).click();
    await expect(page.locator('.pb-machines article')).toContainText("oa_dm3 · 3 players");
    await expect(page.locator('.pb-machines article')).toContainText('192.0.2.1:27960');
    await expect(page.locator('.pb-machines article').getByRole('button',{name:'Join game'})).toBeVisible();
    const machine=page.locator('.pb-machines article');
    await expect(machine.getByRole("button",{name:"Start a party"})).toBeVisible();
    await expect(machine).toContainText("245 MB RAM");
    await expect(machine.getByRole("button",{name:"Restore settings"})).toBeDisabled();
    await machine.getByRole("button",{name:"Kick",exact:true}).click();
    await expect(machine).toContainText("Remove Fixture Player");
    await machine.getByRole("button",{name:"Cancel",exact:true}).click();
    await machine.getByRole("button",{name:"Back up settings"}).click();
    await expect(machine).toContainText("replaces the previous settings backup");
    await machine.getByRole("button",{name:"Cancel",exact:true}).click();
    await machine.locator(".premium-select-btn:visible").first().click();
    await page.locator(".premium-select-item:visible").filter({hasText:"Luanti"}).click();
    await expect(machine).toContainText("UDP 30000");
    await machine.getByText("Check status",{exact:true}).click();
    await expect(machine.getByRole("button",{name:"Back up world"})).toBeEnabled();
    await machine.getByRole("button",{name:"Restore world"}).click();
    await expect(machine).toContainText("previous world is retained");
    await machine.getByRole("button",{name:"Cancel",exact:true}).click();
    await page.getByText('Orbit · Amazon Lightsail',{exact:true}).click();
    await page.getByLabel('AWS access portal').fill('https://example.awsapps.com/start');
    await page.getByLabel('Identity Center home region').fill('us-east-1');
    await page.getByRole('button',{name:'Connect AWS account'}).click();
    await page.getByRole('button',{name:'Use existing Ubuntu server'}).click();
    await expect(page.getByText(/No compatible running Ubuntu/)).toBeVisible();
    await page.getByText('Plan another server',{exact:true}).click();
    await page.getByPlaceholder('Search by title or edition').fill('OpenArena');
    await page.locator('.pbp-search button').click();
    await expect(page.locator('.pbp-body aside')).toContainText('Fits your Arena plan');
    await page.getByText("Set up a server",{exact:true}).click();
    await expect(page.locator('form select[name=slots]')).toHaveValue('4');
  } finally {
    if(app)await app.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5});
  }
});
