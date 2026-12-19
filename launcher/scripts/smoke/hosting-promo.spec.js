const { test, expect, _electron } = require('@playwright/test');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

test('My Servers lists every game, checks package size and keeps party games separate',async ({},testInfo)=>{
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'pb-hosting-promo-'));
  let app;
  try {
    const env = {...process.env, PLAYBOUND_SMOKE_ROOT:root, PLAYBOUND_HOSTING_PROMO:'1'};
    delete env.ELECTRON_RUN_AS_NODE;
    app = await _electron.launch({args:[path.join(__dirname,'entry.js')],env});
    const page = await app.firstWindow();
    await expect(page.locator('#site-account-name')).toHaveText('Smoke User');
    await page.locator('#site-my-servers').click();
    const games = page.locator('[data-catalog="dedicated"]');
    const party = page.locator('[data-catalog="party"]');
    const visible = games.locator('.hosting-tile:visible');
    await expect(visible).toHaveCount(15);
    await expect(party.locator('.hosting-tile:visible')).toHaveCount(16);
    await expect(page.getByRole('heading',{name:/Party Boost/})).toHaveText('Party Boost');
    await games.locator('[data-size="4"]').click();
    await expect(visible).toHaveCount(14);
    await expect(page.locator('#hosting-slots')).toHaveValue('4');
    await games.locator('[data-size="12"]').click();
    await expect(visible).toHaveCount(15);
    await expect(page.locator('#hosting-slots')).toHaveValue('12');
    await games.getByRole('searchbox').fill('original');
    await expect(visible).toHaveCount(1);
    await expect(visible).toContainText('Original');
    await expect(visible).not.toContainText('Base game');
    await expect(party.locator('.hosting-tile:visible')).toHaveCount(16);
    await page.locator('[data-open-panel]').click();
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
