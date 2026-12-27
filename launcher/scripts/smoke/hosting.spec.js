const {test,expect,_electron} = require('@playwright/test');
const picture = require('./picture');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

for (const role of ['owner','moderator']) test(`native hosting workspace (${role})`,async ({},testInfo) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'playbound-hosting-'));
  let application;
  try {
    const env = {...process.env,PLAYBOUND_SMOKE_ROOT:root,PLAYBOUND_SMOKE_HOSTING:role};
    delete env.ELECTRON_RUN_AS_NODE;
    application = await _electron.launch({args:[path.join(__dirname,'entry.js')],env});
    const page = await application.firstWindow();
    await expect(page.locator('#site-account-name')).toHaveText('Smoke User');
    await page.locator('#site-my-servers').click();
    await page.getByRole('button',{name:'Manage Fixture Clubhouse',exact:true}).last().click();
    const host = page.locator('#view-my-servers');
    await expect(host.getByRole('heading',{name:'Fixture Clubhouse'})).toBeVisible();
    await expect(host.getByText('0.10 CPU cores')).toBeVisible();
    const tabs = host.locator('.workspace-manager-tabs');
    for (const name of role === 'owner' ? ['Settings','Maps','Bots','Players','Backups','Maintenance','Access','Activity','Console','Logs'] : ['Maps','Players','Access','Activity']) {
      await tabs.getByRole('button',{name,exact:true}).click();
      await expect(host.locator('[data-content]')).not.toContainText('Loading…');
      await expect(host.locator('[data-message]')).toBeEmpty();
      if(name==="Settings"){
        const raids=host.locator('[data-setting="raids"]');
        await expect(raids).toHaveValue("inherit");
        await host.getByRole("button",{name:"Builder"}).click();
        await expect(raids).toHaveValue("none");
        await expect(host.getByRole("button",{name:"Builder"})).toHaveAttribute("aria-pressed","true");
        const settings=host.locator('[data-form="settings"]');
        await expect(settings.locator('[data-rule-review]')).toContainText('Keep saved setting → None');
        await expect(settings.getByRole('button',{name:'Apply & Restart'})).toBeEnabled();
        await settings.screenshot(picture(testInfo.outputPath('settings.png')));
        expect(await settings.evaluate(form=>form.scrollWidth<=form.clientWidth+1)).toBe(true);
        await settings.getByRole('button',{name:'Undo Raid frequency'}).click();
        await expect(raids).toHaveValue('inherit');
        await expect(settings.locator('[data-rule-review]')).toBeHidden();
        await expect(settings.getByRole('button',{name:'Apply changes'})).toBeDisabled();
      }
      if (name === 'Backups') {
        await expect(host.getByText('Before game night')).toBeVisible();
        await expect(host.getByRole('button',{name:'Restore setup'})).toBeDisabled();
      }
      if (name === 'Players') await expect(host.getByText('Fixture Player',{exact:false})).toBeVisible();
      if (name === 'Logs') {
        await expect(host.locator('.workspace-console')).toContainText('<script>Never execute captured output</script>');
        await expect(host.locator('.workspace-console script')).toHaveCount(0);
        await host.getByRole('button',{name:'Follow live output',exact:true}).click();
        await expect(host.getByRole('button',{name:'Pause live output',exact:true})).toHaveAttribute('aria-pressed','true');
        await host.getByRole('button',{name:'Pause live output',exact:true}).click();
        await expect(host.getByRole('button',{name:'Follow live output',exact:true})).toHaveAttribute('aria-pressed','false');
      }
      await page.setViewportSize({width:900,height:700});
      expect(await page.locator('#content').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }
    if (role === 'owner') {
      await tabs.getByRole('button',{name:'Bots',exact:true}).click();
      await host.locator('[data-setting="bots"]').fill('4');
      await host.getByRole('button',{name:'Apply changes'}).click();
      await expect(host.locator('[data-message]')).toHaveText('Changes applied.');
      await tabs.getByRole('button',{name:'Maintenance',exact:true}).click();
      const schedule = host.locator('[data-schedule-panel]');
      await schedule.getByRole('button',{name:'Add a task'}).click();
      await schedule.getByLabel('What it does',{exact:true}).selectOption('message');
      await schedule.getByRole('button',{name:'Add task',exact:true}).click();
      await expect(schedule.getByRole('alert')).toHaveText('Write the message players should see.');
      await schedule.getByLabel('Message',{exact:true}).fill('Event soon!');
      for (const day of ['Sun','Sat']) await schedule.getByRole('button',{name:day,exact:true}).click();
      await schedule.getByLabel('Time',{exact:true}).selectOption({value:String(20*60+15)});
      await schedule.getByRole('button',{name:'Add task',exact:true}).click();
      await expect(schedule.getByRole('status')).toHaveText('Schedule saved.');
      await expect(schedule).toContainText('Send a chat message · Weekdays at 8:15');
      await schedule.getByLabel(/Email me too/).uncheck();
      await expect(schedule.getByRole('status')).toHaveText('Alerts saved.');
      await schedule.locator('section').first().scrollIntoViewIfNeeded();
      await page.screenshot(picture(testInfo.outputPath('hosting-maintenance.png')));
      await page.evaluate(() => { window.confirm = () => true; });
      await host.getByRole('button',{name:'Start a new world',exact:true}).click();
      await expect(host.locator('[data-schedule-panel]')).toContainText('Making the new world');
      await tabs.getByRole('button',{name:'Insights',exact:true}).click();
      await expect(host.locator('[data-insights-panel]')).toContainText('<b>Rook</b>');
      await tabs.getByRole('button',{name:'Access',exact:true}).click();
      const rights = host.locator('[data-rights-for="friend"]');
      await rights.getByText('Change what Friend can do').click();
      await rights.getByLabel('Restart',{exact:true}).check();
      await rights.getByRole('button',{name:'Save rights'}).click();
      await expect(host.locator('[data-message]')).toHaveText('Rights saved.');
      await expect(rights).toContainText('Custom rights');
      await tabs.getByRole('button',{name:'Console',exact:true}).click();
      const commandPicker = host.locator('.premium-select').filter({has:page.locator('select[name="presetId"]')});
      await commandPicker.locator('.premium-select-btn').click();
      await host.getByRole('option',{name:'Server status',exact:true}).click();
      await expect(host.locator('[data-command-help]')).toHaveText('Show the current map and connected players.');
      await host.getByRole('button',{name:'Send command'}).click();
      await commandPicker.locator('.premium-select-btn').click();
      await host.getByRole('option',{name:'Advanced command',exact:true}).click();
      await host.locator('[name="command"]').fill('status');
      await host.getByRole('button',{name:'Send command'}).click();
      await expect(host.locator('.workspace-console')).toContainText('<script>Never execute output</script>');
      await expect(host.locator('.workspace-console script')).toHaveCount(0);
      await commandPicker.locator('.premium-select-btn').click();
      await host.getByRole('option',{name:'Advanced command',exact:true}).click();
      await host.locator('[name="command"]').fill('fail');
      await host.getByRole('button',{name:'Send command'}).click();
      await expect(host.locator('[data-message]')).toHaveText('Fixture command rejected');
      const writes = fs.readFileSync(path.join(root,'hosting-writes.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
      expect(writes.find(w => w.path.endsWith('/settings')).body).toEqual({settings:{bots:4}});
      const saved = writes.filter(w => w.path.endsWith('/schedule')).map(w => w.body);
      expect(saved[0]).toEqual({timeZone:'UTC',tasks:[{id:'',enabled:true,action:'message',hour:20,minute:15,days:[1,2,3,4,5],whenBusy:'wait',message:'Event soon!'}]});
      expect(saved.at(-2)).toEqual({alerts:{enabled:true,email:false}});
      expect(saved.at(-1)).toEqual({action:'wipe',blueprints:false,nextMap:true});
      await tabs.getByRole('button',{name:'Overview',exact:true}).click();
      await page.screenshot(picture(testInfo.outputPath('hosting-overview.png')));
    } else {
      await expect(tabs.getByRole('button',{name:'Console',exact:true})).toHaveCount(0);
      await expect(tabs.getByRole('button',{name:'Logs',exact:true})).toHaveCount(0);
      await expect(tabs.getByRole('button',{name:'Settings',exact:true})).toHaveCount(0);
      await expect(host.getByRole('button',{name:'Restart',exact:true})).toHaveCount(0);
      expect(fs.existsSync(path.join(root,'hosting-writes.jsonl'))).toBe(false);
    }
  } finally {
    if (application) await application.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:200});
  }
});

test('private hosting clears credentials between games and lets the owner rotate them while stopped', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'pb-valheim-'));
  let app;
  try {
    const env = {...process.env,PLAYBOUND_SMOKE_ROOT:root,PLAYBOUND_SMOKE_HOSTING:'private'};
    delete env.ELECTRON_RUN_AS_NODE;
    app = await _electron.launch({args:[path.join(__dirname,'entry.js')],env});
    const page = await app.firstWindow();
    await expect(page.locator('#site-account-name')).toHaveText('Smoke User');
    await page.locator('#site-my-servers').click();
    const host = page.locator('#view-my-servers');
    await expect(host.locator('.sv-server')).toHaveCount(1);
    await expect(host.locator('.sv-server')).toContainText('Offline');
    await host.getByRole('button',{name:/^Create a server/}).click();
    const form = host.locator('form').filter({hasText:'Create a server'});
    const choose = async (name, option) => {
      const field = form.locator('.premium-select').filter({has:page.locator(`select[name=${name}]`)});
      await field.locator('.premium-select-btn').click();
      await field.getByRole('option',{name:option,exact:true}).click();
    };
    await choose('game','Valheim');
    const password = form.getByLabel('World password');
    await expect(password).toHaveAttribute('type','password');
    await expect(form.locator('[name=slots]')).toHaveValue('10');
    await password.fill('short');
    expect(await password.evaluate(el=>el.checkValidity())).toBe(false);
    await choose('game','Xonotic');
    await expect(form.locator('[name=token]')).toHaveCount(0);
    await choose('game','Valheim');
    await expect(password).toHaveValue('');
    await form.locator('[name=name]').fill('Test World');
    await password.fill('Valid_Test-1');
    await form.getByRole('button',{name:'Save setup'}).click();
    await expect(form).toHaveCount(0);
    await expect(host.locator('.sv-note')).toHaveText('Server saved.');
    await host.getByRole('button',{name:/^Manage /}).click();
    await host.locator('.workspace-manager-tabs').getByRole('button',{name:'Settings'}).click();
    await host.getByLabel('World password').fill('Valid_Test-2');
    await host.getByRole('button',{name:'Save new credential'}).click();
    await expect(host.locator('[data-message]')).toHaveText('Server credential updated.');
    await expect(host.getByLabel('World password')).toHaveValue('');
    const calls=fs.readFileSync(path.join(root,'hosting-writes.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
    expect(calls.map(c=>c.path)).toEqual(['/api/hosting/servers','/api/hosting/servers/0123456789abcdef01234567/token']);
    expect(calls.map(c=>c.body.token)).toEqual(['Valid_Test-1','Valid_Test-2']);
  } finally {
    if(app) await app.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5});
  }
});
