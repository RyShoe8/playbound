const { test, expect, _electron } = require('@playwright/test');
const picture = require('./picture');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

test('My Servers plans Arena by tier, Forge by machine and Orbit by cloud size',async ({},testInfo)=>{
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'pb-hosting-promo-'));
  let app;
  try {
    const env = {...process.env, PLAYBOUND_SMOKE_ROOT:root, PLAYBOUND_HOSTING_PROMO:'1'};
    delete env.ELECTRON_RUN_AS_NODE;
    app = await _electron.launch({args:[path.join(__dirname,'entry.js')],env});
    const page = await app.firstWindow();
    // The plan checks exercise real clicks between sections. Avoid waiting on
    // smooth scrolling after every redraw on virtual Mac displays.
    await page.emulateMedia({reducedMotion:"reduce"});
    if (process.platform === "darwin" && process.env.GITHUB_ACTIONS) {
      page.setDefaultTimeout(90000);
      // All three plans share selections and four screenshots. Together
      // they can exceed ten minutes on the shared Intel Mac runner.
      test.setTimeout(15 * 60_000);
    }
    await expect(page.locator('#site-account-name')).toHaveText('Smoke User');
    await page.locator('#site-my-servers').click();
    const flow=page.locator('.hf');
    const side=flow.locator('.hf-side');
    const tab=name=>flow.getByRole('tab',{name:new RegExp(name)});
    const pick=name=>flow.locator('.hf-card').filter({hasText:name}).locator('.hf-card-main').click();
    const players=n=>side.getByRole('button',{name:new RegExp('^'+n+' ')}).click();
    await expect(tab('Arena')).toHaveAttribute('aria-selected','true');
    await expect(flow).toContainText('2 games to choose from');
    await expect(tab('Arena')).toContainText("Bring your Crew for up to 4 extra party slots");
    await expect.poll(()=>tab('Arena').locator('img[src="./crew.svg"]').evaluate(img=>img.naturalWidth)).toBeGreaterThan(0);
for (const [name, games] of [['Arena', /dedicated server games/], ['Forge', /on Windows, \d+ on Ubuntu/], ['Orbit', /Amazon bills you separately/]])
      await expect(tab(name)).toContainText(games);
    // Below the plans: the control panel, questions and support, as on the website.
    await page.locator('.ps [data-open-panel]').scrollIntoViewIfNeeded();
    await expect(page.locator('.ps-features li')).toHaveCount(8);
    await expect(page.locator('.ps-shelf li:visible')).toHaveCount(2);
    await page.locator('.ps-filters').getByRole('button',{name:/^Maps/}).click();
    await expect(page.locator('.ps-shelf li:visible')).toHaveText(/OpenArena/);
    await page.screenshot(picture(testInfo.outputPath('showcase.png')));
    await expect(page.locator('.ps-questions details')).toHaveCount(3);
    await expect(page.getByRole('heading',{name:'Hosting support'})).toBeAttached();
    await page.locator('.ps [data-open-panel]').click();
    await expect(page.locator('dialog [data-practice]')).toContainText('Friday Night Arena');
    await page.getByRole('button',{name:'Close demo'}).click();
    await expect(page.locator('dialog.panel-demo')).toHaveCount(0);
    await flow.getByRole('button',{name:/^Strategy/}).click();
    await expect(flow.locator('.hf-card')).toHaveCount(1);
    await flow.getByRole('button',{name:/^All genres/}).click();
    // The level follows the most demanding game.
    await pick('OpenArena');
    await expect(side).toContainText('Arena Basic');
    await pick('Hedgewars');
    await expect(side).toContainText('Arena Pro');
    await expect(side).toContainText('Needed for Hedgewars');
    const picker = await flow.locator('.hf-pick').elementHandle();
    const summary = await side.elementHandle();
    await players(12);
    await expect(side.locator('.hf-total')).toContainText('$35');
    await expect(side.locator('.hf-sizes [data-key="12"]')).toHaveAttribute('aria-pressed','true');
    await expect(flow.locator('.hf-pick')).toBeVisible();
    await expect(flow.locator('.hf-place')).toContainText(/~\d+ ms/);
    await flow.locator('.hf-place').click();
    await expect(flow.locator('.hf-plan h2')).toHaveText('Arena Pro');
    await expect(flow.locator('.hf-location')).toBeVisible();
    await expect(side).toContainText('US Central');
    expect(await picker.evaluate(node => node.isConnected)).toBe(true);
    expect(await summary.evaluate(node => node.isConnected)).toBe(true);
    await players(4);
    await expect(side.locator('.hf-total')).toContainText('$13');
    await expect(flow.locator('.hf-place')).toHaveAttribute('aria-pressed','true');
    await players(12);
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
    await expect(flow.locator('.hf-chosen li')).toHaveCount(2);
    await flow.locator('.hf-systems').getByRole('button',{name:'Ubuntu server'}).click();
    await flow.locator('.hf-systems').getByRole('button',{name:'Windows PC'}).click();
    await expect(side).not.toContainText('false');
    await side.locator('.hf-sizes').getByRole('button',{name:/^8 /}).click();
    await expect(side).toContainText('2 servers, 16 players');
    await side.getByRole('button',{name:'One at a time'}).click();
    await expect(side).toContainText('8 players');
    await side.getByRole('button',{name:'All together'}).click();
    // A machine that is too small says so; one that fits moves on.
    await flow.getByRole('button',{name:'Check one I have'}).click();
    await flow.getByLabel('CPU cores').fill('1');
    await flow.getByLabel('Memory (GB)').fill('2');
    await expect(flow.locator('.hf-verdict h3')).toHaveAttribute('data-grade','short');
    await flow.getByLabel('CPU cores').fill('16');
    await flow.getByLabel('Memory (GB)').fill('64');
    await flow.getByLabel('Free storage (GB)').fill('500');
    await expect(flow.locator('.hf-verdict h3')).toHaveAttribute('data-grade','good');
    await expect(flow.locator('.hf-verdict')).not.toContainText('false');
    await flow.getByRole('button',{name:'Continue with this machine'}).click();
    await expect(flow.locator('.hf-plan h2')).toHaveText('Your Forge plan');
    await flow.getByRole('button',{name:/3 machines/}).click();
    await expect(flow.locator('.hf-price')).toContainText('$70');
    await flow.getByRole('button',{name:'Monthly'}).click();
    await expect(flow.locator('.hf-price')).toContainText('$9.99');
    await expect(side).toContainText('private pilot');
    await page.screenshot(picture(testInfo.outputPath('forge.png')));
    await tab('Orbit').click();
    await expect(side.locator('.hf-chosen li')).toHaveCount(2);
    await expect(flow.locator('.hf-place')).toHaveCount(6);
    await expect(flow.locator('.hf-cloud-price')).toContainText('$');
    await flow.locator('.hf-place').first().click();
    await expect(flow.locator('.hf-plan h2')).toHaveText('Your Orbit plan');
    await expect(side).toContainText('Amazon');
    await page.screenshot(picture(testInfo.outputPath('orbit.png')));
    await flow.getByRole('button',{name:'Try the control panel'}).click();
    const demo=page.locator('[data-practice]');
    await demo.locator('nav [data-tab="Maps"]').click();
    await expect(demo).toContainText('Stormkeep');
    await demo.locator('nav [data-tab="Players"]').click();
    await expect(demo).toContainText('Sidewinder');
    // Capture the visible dialog in place, without asking Playwright to
    // scroll a live, resizing control panel inside its own modal.
    await expect(demo).toBeVisible();
    await expect(demo).toBeInViewport();
    await page.screenshot(picture(testInfo.outputPath('demo.png')));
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
    const picker = (label) => license.locator('label').filter({hasText:label}).locator('.premium-select-btn');
    await expect(picker('Product')).toContainText('Forge');
    await picker('Product').click();
    await page.locator('.premium-select-item:visible').filter({hasText:'Orbit'}).click();
    await expect(picker('Product')).toContainText('Orbit');
    await picker('Machine allowance').click();
    await page.locator('.premium-select-item:visible').filter({hasText:'3 machines'}).click();
    await expect(license).toContainText('$70 USD due today');
    await picker('Billing cycle').click();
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
    await expect(machine).toContainText("No mods yet");
    await machine.getByLabel("Search free Luanti mods").fill("circuits");
    await machine.getByRole("button",{name:"Find mods"}).click();
    await machine.getByRole("button",{name:"Add Mesecons"}).click();
    await expect(machine.getByRole("button",{name:"Remove Mesecons"})).toBeVisible();
    await machine.getByRole("button",{name:"Remove Mesecons"}).click();
    await expect(machine).toContainText("shows as unknown until you add it again");
    if(process.env.PB_SHOT)await machine.screenshot({path:process.env.PB_SHOT});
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
