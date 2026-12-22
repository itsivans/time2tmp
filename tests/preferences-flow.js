const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

module.exports = async function preferencesFlow(browser,base,preview) {
  const context=await browser.newContext({locale:'it-IT',timezoneId:'Europe/Rome',colorScheme:'dark',
    viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(5000);
  const settingsPath='users/test-user/settings/preferences';
  const templates=[
    {id:'wake',emoji:'🌅',name:'Wake',tag:'Sleep'},
    {id:'arrive',emoji:'🏢',name:'At Work',tag:'Survive'},
    {id:'leave',emoji:'🚶',name:'Left Work',tag:'Work'},
    {id:'play',emoji:'🎮',name:'Gaming',tag:'Gaming'}
  ];
  let settings={templates,tags:{custom:[{name:'Gaming',category:'bad'}],showDefaults:true}};
  let activities=[];
  const mock=fs.readFileSync(path.join(__dirname,'fixtures/firebase-mock.js'),'utf8');
  await context.route('**/*',route=>{
    const url=route.request().url();
    if(url.startsWith(base+'/js/config.js')) return route.fulfill({contentType:'application/javascript',body:mock+
      ';fixtureStore.clear();fixtureStore.set("'+settingsPath+'",'+JSON.stringify(settings)+');'+
      JSON.stringify(activities)+'.forEach((value,i)=>fixtureStore.set("users/test-user/activities/e"+i,value));'});
    if(url.startsWith(base+'/')||url.startsWith('https://www.gstatic.com/firebasejs/'))return route.continue();
    return route.abort();
  });
  const click=sel=>page.locator(sel).click();
  const read=()=>page.evaluate(p=>fixtureStore.get(p),settingsPath);
  const snap=async name=>{if(preview)await preview(page,name);};
  const go=async path=>page.goto(base+path,{waitUntil:'networkidle'});
  const setTime=async time=>{
    await page.clock.setFixedTime(new Date(time+'+01:00'));
    await page.evaluate(()=>updateTimeRemaining());
  };
  try {
    await page.clock.setFixedTime(new Date('2026-12-14T17:00:00+01:00'));
    await go('/index.html');
    assert.equal(await page.locator('#timeLeft').innerText(),'7h');
    assert.equal(await page.locator('.template-chip.solo').count(),4);
    assert.deepEqual(await read(),settings);
    assert.ok(await page.locator('#firstSteps').isVisible());
    await snap('welcome');
    await click('#firstSteps a');
    await page.waitForSelector('#guide[data-step=welcome]');
    await click('#guideExit');
    await go('/pages/settings.html#guida');
    await page.waitForSelector('#guida[open]');
    assert.equal(await page.locator('#guida li').count(),3);
    await snap('guide');
    assert.deepEqual(await read(),settings);
    await click('#saveBedtime');
    assert.equal((await read()).bedtime,'23:00');
    assert.deepEqual((await read()).templates,templates);
    await click('#clearBedtime');
    assert.equal((await read()).bedtime,null);
    assert.deepEqual((await read()).templates,templates);
    await click('#saveBedtime');
    await click('#pairEditor summary');
    await page.locator('#pairPlace').fill('Ufficio');
    await page.locator('#pairIn').selectOption('arrive');
    await page.locator('#pairOut').selectOption('arrive');
    await click('#pairSave');
    assert.match(await page.locator('#pairFeedback').innerText(),/diversi/);
    assert.deepEqual((await read()).templates,templates);
    await page.locator('#pairOut').selectOption('leave');
    await page.evaluate(()=>document.querySelector('#templates').scrollIntoView());
    if(preview) await page.locator('#toast.show').waitFor({state:'hidden'});
    await snap('pair');
    await click('#pairSave');
    await page.waitForSelector('.pair-row');
    settings=await read();
    assert.deepEqual(settings.templates.map(t=>t.name),templates.map(t=>t.name));
    assert.deepEqual(settings.templates.map(t=>t.tag),templates.map(t=>t.tag));
    assert.deepEqual(settings.templates.map(t=>t.direction),[null,'in','out',null]);
    await click('.pair-row button');
    assert.ok((await read()).templates.every(t=>!t.direction && !t.location));

    activities=[['08:00','Wake','Sleep'],['09:00','At Work','Survive'],['12:00','Cinese','Study'],
      ['13:00','Pausa','Other'],['15:00','Valorant','Gaming']].map(([time,activity,tag])=>({timestamp:'2026-12-14T'+time,activity,tag}));
    await go('/index.html');
    assert.equal(await page.locator('#timeLeft').innerText(),'6h');
    assert.equal(await page.locator('#timeLabel').innerText(),'Rimangono');
    assert.equal(await page.locator('#clockTarget').innerText(),'Letto · 23:00');
    assert.equal(await page.locator('#productiveTime').innerText(),'3h');
    assert.equal(await page.locator('#wastedTime').innerText(),'2h');
    const priorEvents=()=>page.evaluate(()=>[...fixtureStore].filter(([key])=>key.includes('/activities/')));
    const originalRows=await priorEvents();
    const time=page.locator('#quickTime');
    await page.locator('#tplPairsGrid .template-chip.in').tap();
    assert.equal(await time.inputValue(),'17:00');
    await page.keyboard.type('1500');
    assert.ok(await page.locator('#quickSave').isDisabled());
    await click('#quickCancel');
    assert.deepEqual(await priorEvents(),originalRows);
    await page.locator('#tplPairsGrid .template-chip.in').tap();
    await page.keyboard.type('1830');
    assert.ok(await page.locator('#quickSave').isDisabled());
    await time.selectText();
    await page.keyboard.type('1630');
    await page.locator('#tplPairsGrid .template-chip.out').tap();
    assert.equal(await time.inputValue(),'16:30');
    assert.deepEqual(await priorEvents(),originalRows);
    await snap('quick-time');
    await time.press('Enter');
    await page.waitForSelector('#undoEvent');
    assert.equal(await page.locator('#savedTime').innerText(),'16:30');
    await snap('quick-saved');
    assert.deepEqual((await priorEvents()).at(-1)[1],{activity:'Left Work',tag:'Work',direction:'out',
      location:settings.templates[2].location,timestamp:'2026-12-14T16:30:00'});
    await click('#undoEvent');
    await page.waitForSelector('#savedEvent',{state:'hidden'});
    assert.deepEqual(await priorEvents(),originalRows);
    await click('#tplUnpairedRow [data-id="play"]');
    await click('#quickSave');
    await page.waitForSelector('#undoEvent');
    assert.equal(await page.locator('.template-chip.just-saved').getAttribute('data-id'),'play');
    assert.equal(await page.locator('#savedEvent .ora-mark').isVisible(),true);
    assert.equal(await page.locator('#wastedTime').innerText(),'4h');
    assert.equal(await page.locator('#savedDuration').innerText(),'2h');
    await click('#undoEvent');
    await page.waitForSelector('#savedEvent',{state:'hidden'});
    assert.equal(await page.locator('.template-chip.just-saved').count(),0);
    assert.equal(await page.locator('#wastedTime').innerText(),'2h');
    assert.deepEqual(await priorEvents(),originalRows);
    assert.deepEqual(await read(),settings);
    assert.equal(await page.locator('#firstSteps').isVisible(),false);
    assert.equal(await page.locator('.template-chip.in .tpl-name').innerText(),'At Work');
    assert.equal(await page.locator('.template-chip.out .tpl-name').innerText(),'Left Work');
    const colors=()=>page.locator('#dayChart span').evaluateAll(bars=>bars.map(bar=>getComputedStyle(bar).backgroundColor));
    const before=await colors();
    assert.equal(before[0],before[1]);
    assert.equal(new Set(before).size,4);
    await snap('home');
    await click('#listMode');
    await click('#dayColors summary');
    assert.equal(await page.locator('#dayLegend div').count(),4);
    await snap('legend');
    await page.evaluate(p=>{
      fixtureStore.get(p).tags.custom[0].category='good';
      fixtureNotify();
    },settingsPath);
    const after=await colors();
    assert.equal(after[2],after[4]);
    assert.notEqual(before[4],after[4]);
    assert.equal(await page.locator('#productiveTime').innerText(),'5h');
    assert.equal(await page.locator('#productiveCount').innerText(),'2 attività');
    assert.equal(await page.locator('#wastedTime').innerText(),'0m');
    for(const width of [320,375,390,860,1024]){
      await page.setViewportSize({width,height:844});
      assert.ok(await page.evaluate(()=>['#clockLink','#clockCard','#timeLabel','#dayColors','.top-tools'].every(s=>{
        const el=document.querySelector(s);
        return el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=innerWidth;
      })),'Home overflow at '+width);
    }
    await setTime('2026-12-14T23:15:00');
    assert.equal(await page.locator('#timeLeft').innerText(),'15m');
    assert.equal(await page.locator('#timeLabel').innerText(),'In ritardo');
    assert.equal(await page.locator('#clockTarget').innerText(),'Letto · 23:00');
    await setTime('2026-12-15T00:30:00');
    assert.equal(await page.locator('#timeLeft').innerText(),'1h 30m');
    assert.equal(await page.locator('#trackedTime').innerText(),'0m');
    await page.evaluate(()=>{
      fixtureStore.set('users/test-user/activities/testWake',{activity:'Wake',tag:'Sleep',timestamp:'2026-12-15T00:30'});
      fixtureNotify();
    });
    await page.waitForFunction(()=>document.querySelector('#timeLeft').textContent==='22h 30m');
    await page.evaluate(()=>fixtureSwitchUser('new-user'));
    await page.waitForFunction(()=>document.querySelector('#clockTarget').textContent==='A mezzanotte');
    assert.ok(await page.locator('#firstSteps').isVisible());
    await click('#dismissGuide');
    assert.equal(await page.locator('#firstSteps').isVisible(),false);
    await go('/pages/settings.html#bedtime');
    assert.equal(await page.locator('#bedtimeInput').inputValue(),'23:00');
    assert.ok(await page.locator('#guida summary').isVisible());
    // Older rules may still reject the new field during deployment.
    await page.evaluate(path=>{
      const original=window.fixtureDoc;
      window.fixtureDoc=key=>{
        const doc=original(key);
        if (key===path) doc.set=async()=>{throw Object.assign(new Error('Permission denied'),{code:'permission-denied'});};
        return doc;
      };
    },settingsPath);
    await page.locator('#bedtimeInput').fill('22:15');
    await click('#saveBedtime');
    assert.match(await page.locator('#bedtimeStatus').innerText(),/solo in questa sessione/);
    assert.deepEqual(await read(),settings);
    await go('/index.html');
    assert.equal(await page.locator('#timeLabel').innerText(),'In ritardo');
    assert.equal(await page.locator('#clockTarget').innerText(),'Letto · 22:15');
    await page.evaluate(()=>fixtureSwitchUser('new-user'));
    await page.waitForFunction(()=>document.querySelector('#clockTarget').textContent==='A mezzanotte');
    await go('/pages/settings.html#bedtime');
    assert.equal(await page.locator('#bedtimeInput').inputValue(),'22:15');
    assert.deepEqual(await read(),settings);
    await click('#saveBedtime');
    assert.equal((await read()).bedtime,'22:15');
    assert.deepEqual((await read()).templates,settings.templates);
    assert.equal(await page.evaluate(()=>SettingsService.getBedtime().localOnly),undefined);
    assert.ok(await page.locator('#confirmQuickTime').isChecked());
    const beforeToggle=await read();
    await page.locator('#confirmQuickTime').uncheck();
    assert.deepEqual(await read(),beforeToggle);
    await go('/index.html');
    await click('#tplUnpairedRow [data-id="play"]');
    await page.waitForSelector('#undoEvent');
    assert.ok(await time.isHidden());
    assert.deepEqual(errors,[]);
  } finally {await context.close();}
};
