/* Browser tests run on synthetic, isolated users. No calls to the database. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

module.exports=async function wrappedFlow(browser,base,savePreview) {
  const context=await browser.newContext({viewport:{width:390,height:844},locale:'it-IT',
    timezoneId:'Europe/Rome',colorScheme:'dark',isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'});
  const events=[];
  const pad=i=>String(i).padStart(2,'0');
  const add=(timestamp,activity='Pausa',tag='Altro')=>events.push({timestamp,activity,tag});
  add('2023-08-03T08:00');
  add('2023-08-03T09:30','Appunti','<b>Lezione</b>');
  // Force archive pagination without using a real activity history.
  for(let i=0;i<400;i++) add('2026-10-12T'+pad(Math.floor(i/60))+':'+pad(i%60));
  for(let i=1;i<=30;i++) {
    const d='2026-11-'+pad(i)+'T';
    const gym=i%2===0;
    add(d+'00:00','Fine giornata','Casa');
    add(d+(gym?'06:45':'08:10'),'Sveglia','Sonno');
    add(d+'09:00',gym?'Corsa':'Colazione',gym?'Sport':'Casa');
    if(i<11) add(d+'12:00','Serie','TV');
    else add(d+'12:00','Pianoforte','Musica');
    add(d+'18:00','Ufficio','Lavoro');
  }
  add('2026-12-01T00:00','Fine giornata','Casa');
  add('2026-12-15T07:15','Sveglia','Sonno');
  add('2026-12-15T09:15','Pianoforte','Musica');
  const mock=fs.readFileSync(path.join(__dirname,'fixtures/firebase-mock.js'),'utf8')+
    ';fixtureStore.clear();'+JSON.stringify(events)+'.forEach((value,i)=>fixtureStore.set("users/test-user/activities/e"+i,value));'+
    'fixtureStore.set("users/test-user/settings/preferences",{theme:"dark",version:1,templates:[]});'+
    'window.before=JSON.stringify([...fixtureStore]);'+
    'if(sessionStorage.getItem("loginFixture")){auth.currentUser=null; auth.signInWithEmailAndPassword=async()=>{sessionStorage.removeItem("loginFixture");fixtureSwitchUser(fixtureUid);return {user:auth.currentUser};};}';
  await context.route('**/*',route=>{
    const url=route.request().url();
    if(url.startsWith(base+'/js/config.js')) return route.fulfill({contentType:'application/javascript',body:mock});
    if(url.startsWith(base+'/')||url.startsWith('https://www.gstatic.com/firebasejs/')||url.startsWith('https://cdn.jsdelivr.net/npm/chart.js@'))return route.continue();
    return route.abort();
  });
  const page=await context.newPage();
  page.setDefaultTimeout(9000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400) errors.push(r.status()+' '+new URL(r.url()).pathname);});
  const click=selector=>page.locator(selector).tap();
  const text=selector=>page.locator(selector).innerText();
  const wait=selector=>page.locator(selector).first().waitFor();
  const stats=base+'/pages/statistics.html?rev=124';
  const preview=async name=>{if(savePreview)await savePreview(page,name);};
  async function checkLayout(width,height=844) {
    await page.setViewportSize({width,height});
    const overflow=await page.evaluate(()=>[...document.querySelectorAll(
      '#wrappedEntry,#wrappedDialog,#wrappedBody,.w-sheet,.w-bar,.w-bottom,.t-title,.stats-shell'
    )].filter(el=>el.clientWidth && el.scrollWidth>el.clientWidth+1).map(el=>el.id||el.className));
    assert.deepEqual(overflow,[],'Horizontal overflow at '+width+'px '+overflow);
  }
  try {
    await page.clock.setFixedTime(new Date('2026-12-15T13:00:00+01:00'));
    await page.goto(stats,{waitUntil:'networkidle'});
    await wait('#wrappedOpen');
    assert.match(await text('#wrappedOpen'),/novembre 2026/);
    assert.deepEqual(await page.locator('#sessionFilters button span').allTextContents(),['Sleep','Sonno','Musica']);
    assert.equal(await text('#sessionFilters [aria-pressed=true]'),'Sonno');
    await page.evaluate(()=>document.documentElement.dataset.theme='light');
    for (const w of [320,375,768,861,1024,1440,390]) await checkLayout(w);
    await page.evaluate(()=>document.documentElement.dataset.theme='dark');
    await preview('entry');
    await click('#wrappedOpen');
    await wait('.w-cover');
    assert.equal(await text('.w-orbit strong'),'20');
    assert.match(await text('.w-cover'),/Pianoforte/);
    assert.match(await text('.w-cover'),/60h/);
    const touch=await context.newCDPSession(page);
    for (const [type,x] of [['touchStart',280],['touchMove',170],['touchMove',80],['touchEnd',null]]) {
      await touch.send('Input.dispatchTouchEvent',{type,touchPoints:x===null?[]:[{x,y:385}]});
    }
    await wait('.w-pair');
    await click('#wrappedBack');
    for(const name of ['cover','change','sleep','focus']){
      if(name!=='cover')await click('#wrappedNext');
      await checkLayout(320,568);
      await checkLayout(390);
      await preview(name);
      if(name==='change')assert.equal(await page.locator('.w-pair').count(),2);
      if(name==='sleep')assert.deepEqual(await page.locator('.w-clock b').allTextContents(),['06:45','08:10']);
      if(name==='focus')assert.equal(await page.locator('[data-choice]').count(),3);
    }
    await click('#wrappedBack');
    await page.keyboard.press('ArrowRight');
    await click('#wrappedNext');
    await wait('[data-end]');
    assert.match(await text('#wrappedBody'),/2h su 1 giorno/);
    await click('#wrappedClose');
    assert.ok(await page.locator('#wrappedOpen').isHidden());
    await page.reload({waitUntil:'networkidle'});
    assert.ok(await page.locator('#wrappedOpen').isHidden());
    assert.ok(await page.locator('#wrappedFocus').isVisible());
    await click('#wrappedArchive');
    await wait('[data-month="2023-08"]');
    assert.equal(await page.locator('.w-row').count(),4);
    await preview('archive');
    await click('[data-month="2023-08"]');
    await wait('.w-cover');
    await click('#wrappedNext');
    assert.equal(await text('.w-rank span'),'<b>Lezione</b>');
    assert.equal(await page.locator('.w-rank span b').count(),0);
    await click('#wrappedLibrary');
    await click('.w-row[data-month="2026-11"]');
    await wait('.w-cover');
    await page.keyboard.press('Escape');
    assert.ok(await page.evaluate(()=>JSON.stringify([...fixtureStore])===window.before));

    await page.evaluate(()=>{
      const read=window.loadActivityWindow;
      window.loadActivityWindow=async(...args)=>{
        window.loadActivityWindow=read;
        return {...await read(...args),asOf:0};
      };
      location.hash='wrapped/2026-12';
    });
    await wait('#wrappedBody [data-library]');
    assert.match(await text('#wrappedBody'),/connessione/);
    assert.ok(await page.evaluate(()=>!UserStorage.get('wrappedSeen','test-user').includes('preview:2026-12')));
    await click('#wrappedClose');

    // Let a read from account A finish after switching to an empty account B.
    await page.evaluate(()=>{
      const read=window.loadActivityWindow;
      window.loadActivityWindow=async(...args)=>{
        const result=await read(...args);
        if(args[1]==='2026-11-01')await new Promise(resolve=>window.releaseRead=resolve);
        return result;
      };
      location.hash='wrapped/2026-11';
    });
    await page.waitForFunction(()=>window.releaseRead);
    await page.evaluate(()=>fixtureSwitchUser('new-user'));
    await page.waitForFunction(()=>document.querySelector('#userLabel').textContent.startsWith('new-user'));
    await click('#wrappedArchive');
    await wait('.w-more a');
    await page.evaluate(()=>window.releaseRead());
    assert.ok(!(await page.locator('body').textContent()).includes('Pianoforte'));
    assert.equal(await page.locator('.w-row').count(),0);
    assert.ok(await page.locator('#wrappedFocus').isHidden());
    assert.ok(await page.locator('#wrappedOpen').isHidden());
    assert.ok(await page.evaluate(()=>JSON.stringify([...fixtureStore])===window.before));
    await click('#wrappedClose');
    await page.evaluate(()=>{
      fixtureStore.set('users/third/activities/first',{timestamp:'2026-12-15T08:00',tag:'Lettura',activity:'Libro'});
      fixtureSwitchUser('third');
    });
    await wait('#wrappedOpen');
    assert.match(await text('#wrappedOpen'),/In corso/);
    await click('#wrappedOpen');
    await wait('.w-cover');
    await click('#wrappedNext');
    assert.match(await text('#wrappedBody'),/ancora intervalli/);
    await click('#wrappedClose');

    await page.goto(base+'/index.html?rev=124',{waitUntil:'networkidle'});
    await click('a[href="pages/statistics.html#wrapped"]');
    await wait('.w-list .w-row[data-month="2026-11"]');
    await click('#wrappedClose');
    await page.evaluate(()=>sessionStorage.setItem('loginFixture','true'));
    await page.goto(stats+'&login=1#wrapped/2026-11');
    await wait('#loginBtn');
    await click('.privacy-info summary');
    assert.match(await text('.privacy-info'),/permessi di lettura/);
    await page.locator('#email').fill('test@example.invalid');
    await page.locator('#pass').fill('fixture-only');
    await click('#loginBtn');
    await wait('.w-cover');
    assert.match(await text('.w-cover'),/Pianoforte/);
    assert.ok(await page.evaluate(()=>JSON.stringify([...fixtureStore])===window.before));
    assert.deepEqual(errors,[]);
  } finally {await context.close();}
};
