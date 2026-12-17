/* Exercise the public UI with an isolated, in-memory account. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
module.exports=async function sessionFlow(browser,base,savePreview) {
  const context=await browser.newContext({viewport:{width:390,height:844},locale:'it-IT',
    timezoneId:'Europe/Rome',colorScheme:'dark',isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'});
  const data=[
    ['09T22:20','Cena','Survive'],['10T02:00','Crypto','Trading'],
    ['11T22:00','Cena','Survive'],['12T02:00','Valorant','Gaming'],
    ['13T00:00','Stop','Other'],['13T08:30','Wake','Sleep'],
    ['13T22:30','Cena','Survive'],['14T08:00','Wake','Sleep'],
    ['14T09:00','Palestra','Exercise'],['14T12:30','Crypto','Trading'],
    ['14T13:15','Pranzo','Survive'],['14T15:00','Valorant','Gaming']
  ].map(([time,activity,tag])=>({activity,tag,timestamp:'2026-12-'+time}));
  const mock=fs.readFileSync(path.join(__dirname,'fixtures/firebase-mock.js'),'utf8')+
    ';for(const path of fixtureStore.keys())if(path.includes("/activities/"))fixtureStore.delete(path);'+
    JSON.stringify(data)+'.forEach((value,i)=>fixtureStore.set("users/test-user/activities/session"+i,value));';
  const page=await context.newPage();
  const errors=[];
  page.setDefaultTimeout(7500);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400) errors.push(r.status()+' '+new URL(r.url()).pathname);});
  await context.route('**/*',route=>{
    const url=route.request().url();
    if(url.startsWith(base+'/js/config.js')) return route.fulfill({contentType:'application/javascript',body:mock});
    if(url.startsWith(base+'/')||url.startsWith('https://www.gstatic.com/firebasejs/')||url.startsWith('https://cdn.jsdelivr.net/npm/chart.js@'))return route.continue();
    return route.abort();
  });
  const click=selector=>page.locator(selector).first().click();
  const text=selector=>page.locator(selector).first().innerText();
  const screenshot=async name=>{if(savePreview)await savePreview(page,name);};
  try {
    await page.clock.setFixedTime(new Date('2026-12-14T15:28:00+01:00'));
    await page.goto(base+'/index.html',{waitUntil:'networkidle'});
    await click('#listMode');
    await page.locator('#timeline em').waitFor();
    assert.ok(await page.locator('#timeline .t-token use').first().evaluate(icon=>icon.getBBox().width>0));
    assert.equal(await text('#trackedTime'),'15h');
    assert.match(await text('#timeline em'),/9h 30m totali/);
    assert.equal(await text('#timeline .t-duration'),'8h oggi');
    await screenshot('home');
    await click('#timeline .t-event');
    assert.deepEqual(await page.locator('#sessionDialog .t-duration').allInnerTexts(),['1h 30m','8h']);
    await screenshot('wake');
    await click('#sessionDialog a');
    await page.waitForLoadState('networkidle');
    assert.equal(await text('#sessionFilters [aria-pressed=true]'),'Sonno');
    assert.ok(await page.locator('.t-more use').evaluate(icon=>icon.getBBox().width>0));
    assert.deepEqual(await page.locator('.t-measures strong').allInnerTexts(),['9h','2','18h']);
    await screenshot('stats');
    await click('.t-data-row');
    assert.equal(await text('#sessionDialog .t-total b'),'9h 30m');
    await click('[data-action=day]');
    assert.equal(await text('#sessionDialog .t-total b'),'10h');
    await screenshot('sunday');
    await click('[data-action=whole]');
    assert.equal(await text('#sessionDialog .t-total b'),'8h 30m');
    await click('[data-action=close]');
    for(const [tag,start,total,parts] of [['Gaming','22:00','4h',['2h','2h']],['Trading','22:20','3h 40m',['1h 40m','2h']]]){
      await click('#sessionFilters button:has-text("'+tag+'")');
      await click('.t-data-row:has-text("'+start+'")');
      assert.equal(await text('#sessionDialog .t-total b'),total);
      assert.deepEqual(await page.locator('#sessionDialog .t-duration').allInnerTexts(),parts);
      await click('[data-action=close]');
    }
    await click('.t-more');
    await click('.t-popup-list button:has-text("Exercise")');
    assert.equal(await text('.t-measures strong'),'1h');
    await click('#sessionPeriod');
    await page.locator('#perEnd').fill('2026-12-12');
    await click('#perApply');
    await page.waitForFunction(()=>document.querySelector('#sessionDates').textContent.includes('12 dic'));
    await click('#sessionFilters button:has-text("Gaming")');
    assert.equal(await text('.t-measures strong'),'4h');
    for(const width of [320,375,390,550,768,861,1024,1440]){
      await page.setViewportSize({width,height:844});
      await page.waitForFunction(()=>document.querySelectorAll('#sessionResults .t-inspect').length===(innerWidth>=861?1:0));
      const overflow=await page.evaluate(()=>[...document.querySelectorAll('.stats-shell,.t-box,.t-data-row,.t-title,.t-filters,.t-measures,.t-bar')].filter(el=>el.clientWidth && el.scrollWidth>el.clientWidth+1).map(el=>el.className));
      assert.deepEqual(overflow,[],'Statistics at '+width+'px: '+overflow);
    }
    await screenshot('desktop');
    assert.equal(await page.evaluate(()=>[...fixtureStore.keys()].filter(k=>k.includes('/activities/')).length),data.length);
    // Recover a late activity from the review screen, preserving the existing morning.
    await page.setViewportSize({width:390,height:844});
    await page.goto(base+'/index.html#recupera/2026-12-13');
    await page.fill('#recoverRows input[type=time]','23:00');
    await page.fill('#recoverRows input:not([type=time])','Lettura');
    await page.selectOption('#recoverRows select','Study');
    await click('#recoverSubmit');
    await click('#previewNightRow');
    await page.fill('#nightRows input[type=time]','08:00');
    await page.fill('#nightRows input:not([type=time])','Trading');
    await page.selectOption('#nightRows select','Work');
    await click('#recoverSubmit');
    assert.match(await text('#recoverStatus'),/14\/12.*08:00/);
    await page.fill('#nightRows input[type=time]','02:00');
    await click('#recoverSubmit');
    assert.match(await text('#recoverPreview .night-split'),/23:00.*02:00.*13\/12.*1h.*14\/12.*2h/);
    await click('#recoverSubmit');
    await page.waitForSelector('#recoverDialog',{state:'hidden'});
    const saved=await page.evaluate(()=>[...fixtureStore.values()].filter(r=>r.timestamp).map(r=>r.timestamp).sort());
    assert.deepEqual(saved,[...data.map(r=>r.timestamp),'2026-12-13T23:00:00','2026-12-14T02:00:00'].sort());
    assert.deepEqual(errors,[]);
  } finally {await context.close();}
};
