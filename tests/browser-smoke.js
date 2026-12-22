/* Run with PLAYWRIGHT_MODULE pointing to an installed Playwright package if needed. */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname,'../dist');
const mime = {'.js':'application/javascript','.css':'text/css','.json':'application/json','.html':'text/html','.png':'image/png','.svg':'image/svg+xml'};
const headers = require('../firebase.json').hosting.headers[0].headers;
const server = http.createServer((request,response) => {
  const pathname = new URL(request.url,'http://local').pathname;
  const file = path.resolve(root,'.'+decodeURIComponent(pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root+path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {response.writeHead(404);response.end();return;}
  for (const header of headers) response.setHeader(header.key,header.value);
  response.setHeader('Content-Type',mime[path.extname(file)] || 'application/octet-stream');
  response.end(fs.readFileSync(file));
});
(async () => {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'msedge',headless:true});
  const failures=[];
  let checks=0;
  try {
    const publicContext=await browser.newContext({serviceWorkers:'block'});
    const publicPage=await publicContext.newPage();
    publicPage.on('pageerror',error=>failures.push(error.message));
    await publicPage.goto(base,{waitUntil:'networkidle',timeout:30000});
    await publicPage.locator('#authBox').waitFor({state:'visible',timeout:15000});
    assert.equal(await publicPage.evaluate(()=>firebase.SDK_VERSION),'13.4.0');checks++;
    assert.equal(await publicPage.evaluate(()=>typeof auth.sendPasswordResetEmail),'function');checks++;
    await publicContext.close();

    const trustedContext=await browser.newContext({serviceWorkers:'block'});
    await trustedContext.addInitScript(()=>localStorage.setItem('tt_trusted_device','true'));
    const trustedPage=await trustedContext.newPage();
    trustedPage.on('pageerror',error=>failures.push(error.message));
    await trustedPage.goto(base,{waitUntil:'networkidle'});
    await trustedPage.locator('#authBox').waitFor({state:'visible'});
    assert.equal(await trustedPage.locator('#trustedDevice').isChecked(),true);checks++;
    await trustedContext.close();

    const unavailableContext=await browser.newContext({serviceWorkers:'block'});
    await unavailableContext.route('https://www.gstatic.com/firebasejs/**',route=>route.abort());
    const unavailablePage=await unavailableContext.newPage();
    await unavailablePage.goto(base,{waitUntil:'networkidle'});
    await unavailablePage.getByRole('alert').first().waitFor({state:'visible'});
    assert.equal(await unavailablePage.locator('#loginBtn').isDisabled(),true);checks++;
    await unavailableContext.close();

    const context=await browser.newContext({serviceWorkers:'block',timezoneId:'Europe/Rome'});
    // Keep real SDK files and their SRI/CSP checks, replacing only the local backend adapter.
    await context.route(/\/js\/config\.js(?:\?v=12)?$/,route=>route.fulfill({contentType:'application/javascript',body:fs.readFileSync(path.join(__dirname,'fixtures/firebase-mock.js'),'utf8')}));
    await context.route('https://*.googleapis.com/**',route=>route.abort());
    const page=await context.newPage();
    await page.clock.setFixedTime(new Date('2026-12-11T14:32:00+01:00'));
    await page.setViewportSize({width:390,height:844});
    page.on('pageerror',error=>failures.push(error.message));
    page.on('dialog',dialog=>dialog.accept());
    await page.goto(base,{waitUntil:'networkidle'});
    await page.locator('#appBox').waitFor({state:'visible'});
    await page.evaluate(()=>{
      window.addEventListener('securitypolicyviolation',()=>window.__cspBlocks=(window.__cspBlocks||0)+1);
      document.body.insertAdjacentHTML('beforeend','<img id="cspProof" src="data:image/png;base64,invalid" onerror="window.__securityProbe=true">');
    });
    await page.waitForFunction(()=>window.__cspBlocks>0);
    assert.equal(await page.evaluate(()=>window.__securityProbe),undefined);checks++;
    await page.locator('#cspProof').evaluate(element=>element.remove());
    await page.waitForFunction(()=>document.querySelectorAll('#timeline li').length===4);
    await page.locator('#dayMore').click();
    assert.deepEqual(await page.locator('#timeline li time').allTextContents(),['12:30','11:10','09:40','08:00']);checks++;
    assert.deepEqual(await page.locator('#dayChart span').evaluateAll(bars=>bars.map(bar=>bar.dataset.eventId)),['a','b','c','d']);checks++;
    assert.equal(await page.locator('#trackedTime').innerText(),'12h 30m');checks++;
    assert.equal(await page.locator('#timeline img').count(),0);checks++;
    for(const width of [320,390,768,1024,1440]){
      await page.setViewportSize({width,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
        [...document.querySelectorAll('.summary,.home-grid section,#dateTime,#tag')].every(el=>el.getBoundingClientRect().right<=innerWidth)));checks++;
    }
    await page.setViewportSize({width:390,height:844});
    await page.locator('#themeBtn').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');checks++;
    await page.locator('#themeBtn').click();
    const editLatest=page.locator('#timeline li .edit-record').first();
    await editLatest.click();
    await page.locator('#editActivity').fill('Correzione');
    await page.locator('#editTime').fill('13:00');
    await page.locator('#saveEdit').click();
    await page.waitForFunction(()=>document.querySelector('#trackedTime').textContent==='13h');
    assert.equal(await page.evaluate(()=>fixtureStore.get('users/test-user/activities/d').activity),'Correzione');checks++;
    await editLatest.click();
    await page.evaluate(()=>{fixtureStore.get('users/test-user/activities/d').activity='Da altro dispositivo';fixtureNotify();});
    await page.locator('#saveEdit').click();
    await page.getByText('La registrazione è cambiata.',{exact:false}).waitFor();
    assert.equal(await page.evaluate(()=>fixtureStore.get('users/test-user/activities/d').activity),'Da altro dispositivo');checks++;
    await page.locator('#cancelEdit').click();
    assert.equal(await page.locator('#activity').isVisible(),false);checks++;
    await page.locator('#toggleManual').click();
    await page.locator('#activity').fill('Attività manuale');
    await page.locator('#tag').selectOption('Study');
    await page.locator('#dateTime').fill('2026-12-11T13:45');
    await page.locator('#addBtn').click();
    await page.waitForFunction(()=>document.querySelector('#trackedTime').textContent==='13h 45m');
    assert.equal(await page.locator('#dayLastTime').innerText(),'13:45');checks++;
    await page.clock.setFixedTime(new Date('2026-12-11T14:34:00+01:00'));

    await page.locator('.template-chip.in').first().click();
    assert.equal(await page.locator('#quickTime').inputValue(),'14:34');checks++;
    await page.locator('#quickSave').click();
    await page.waitForFunction(()=>[...fixtureStore.values()].some(value=>value.direction==='in'));
    assert.ok(await page.evaluate(()=>[...fixtureStore.values()].some(value=>value.direction==='in' && value.location==='casa')));checks++;
    await page.waitForFunction(()=>document.querySelector('#dayLastTime').textContent==='14:34');
    await editLatest.click();
    await page.locator('#editActivity').fill('Ingresso casa');
    await page.locator('#saveEdit').click();
    await page.waitForFunction(()=>document.querySelector('#dayLastName').textContent==='Ingresso casa');
    assert.ok(await page.evaluate(()=>[...fixtureStore.values()].some(value=>value.activity==='Ingresso casa' && value.direction==='in' && value.location==='casa')));checks++;
    await page.evaluate(()=>setLast({activity:'<img src=x>',tag:'Work',timestamp:'<img src=x onerror=alert(1)>'}));
    assert.equal(await page.locator('#lastRecord img').count(),0);checks++;
    await page.clock.setFixedTime(new Date('2026-12-12T00:03:00+01:00'));
    await page.evaluate(()=>updateTimeRemaining());
    await page.waitForFunction(()=>document.querySelector('#trackedTime').textContent==='0m');
    assert.equal(await page.locator('#timeline li').count(),0);checks++;
    await page.evaluate(()=>{
      fixtureStore.set('users/test-user/activities/wake',{activity:'Wake',tag:'Sleep',timestamp:'2026-12-12T00:02'});
      fixtureNotify();
    });
    await page.waitForFunction(()=>document.querySelector('#trackedTime').textContent==='2m');
    assert.equal(await page.locator('#timeline .t-duration').innerText(),'2m oggi');checks++;
    assert.match(await page.locator('#timeline em').innerText(),/9h 28m totali/);checks++;
    await page.locator('#timeline .t-event').click();
    assert.equal(await page.locator('#sessionDialog .t-total b').innerText(),'9h 28m');checks++;
    assert.deepEqual(await page.locator('#sessionDialog .t-duration').allInnerTexts(),['9h 26m','2m']);checks++;
    await page.locator('#sessionDialog .t-x').click();
    await page.clock.setFixedTime(new Date('2026-12-11T14:35:00+01:00'));
    await page.evaluate(()=>updateTimeRemaining());
    await page.waitForFunction(()=>document.querySelectorAll('#timeline li').length===6);
    await page.evaluate(()=>fixtureSwitchUser('second-user'));
    await page.waitForFunction(()=>document.querySelector('#lastRecord').textContent==='');
    assert.equal(await page.locator('#activitySuggestions option').count(),0);checks++;

    assert.equal(await page.locator('#timeline li').count(),0);checks++;
    await page.setViewportSize({width:1280,height:840});
    await page.goto(base+'/pages/statistics.html',{waitUntil:'networkidle'});
    await page.locator('#dayPick').fill('2026-12-11');
    await page.evaluate(()=>renderAll());
    assert.equal(await page.locator('#dailyRank img,#recTbody img,#mapList img').count(),0);
    assert.ok((await page.locator('#dailyRank').textContent()).includes('<img src=x onerror=alert(1)>'));checks++;
    await page.evaluate(()=>openEdit('a'));
    await page.locator('#editActivity').fill('Attività aggiornata');
    await page.locator('#saveEditBtn').click();
    await page.waitForFunction(()=>fixtureStore.get('users/test-user/activities/a').activity==='Attività aggiornata');
    assert.ok((await page.locator('#recTbody').textContent()).includes('Attività aggiornata'));checks++;
    // The following date is outside both the day and the period being shown.
    await page.evaluate(async()=>{
      fixtureStore.set('users/test-user/activities/eve',{activity:'Fine sessione',tag:'Work',timestamp:'2026-11-30T22:20'});
      fixtureStore.set('users/test-user/activities/night',{activity:'Lettura',tag:'Reading',timestamp:'2026-12-01T02:00:00'});
      fixtureStore.set('users/test-user/activities/morning',{activity:'Wake',tag:'Sleep',timestamp:'2026-12-01T07:10'});
      $('#dayPick').value=$('#perEnd').value='2026-11-30';
      $('#perType').value='month';
      await renderAll();
    });
    assert.match(await page.locator('#dailyRank').innerText(),/Reading\s+1h 40m/);checks++;
    assert.match(await page.locator('#perRank').innerText(),/Reading\s+1h 40m/);checks++;
    assert.equal(await page.locator('#d_avail').innerText(),'1h 40m');checks++;
    await page.evaluate(async()=>{
      $('#dayPick').value='2026-12-01';
      $('#perEnd').value='2026-12-01';
      $('#perType').value='week';
      await renderAll();
    });
    assert.match(await page.locator('#dailyRank').innerText(),/Reading\s+2h/);checks++;
    assert.match(await page.locator('#perRank').innerText(),/Reading\s+3h 40m/);checks++;
    await page.clock.setFixedTime(new Date('2026-12-15T00:01:00+01:00'));
    await page.evaluate(async()=>{
      $('#dayPick').value=$('#perEnd').value='2026-12-13';
      await renderAll();
    });
    assert.equal(await page.locator('#daySleep').innerText(),'');checks++;
    assert.equal(await page.locator('#periodSleep').innerText(),'');checks++;
    await page.evaluate(async()=>{
      $('#dayPick').value=$('#perEnd').value='2026-12-14';
      await renderAll();
    });
    assert.equal(await page.locator('#periodSleep').innerText(),'Sleep automatico nel periodo · 24h');checks++;
    assert.equal(await page.locator('#daySleep').innerText(),'Sleep · 24h (automatico 24h)');checks++;
    assert.equal(await page.locator('#d_avail').innerText(),'0m');checks++;
    await page.locator('#sessionFilters button').filter({hasText:'Sonno'}).click();
    await page.locator('#sessionDays').click();
    assert.equal(await page.locator('#sessionResults .t-data-row').count(),1);checks++;
    assert.match(await page.locator('#sessionResults .t-data-row').innerText(),/Automatico/);checks++;
    await page.locator('#sessionFull').click();
    assert.equal(await page.locator('#sessionResults .t-data-row').count(),0);checks++;
    assert.match(await page.locator('#sessionResults').innerText(),/Nessuna sessione/);checks++;
    const cachedTotal=await page.evaluate(async()=>{
      const cache = {
        where(){return this;}, orderBy(){return this;}, limit(){return this;},
        async get(){return {docs:[],metadata:{fromCache:true}};}
      };
      const {items,asOf}=await loadActivityWindow(cache,'2026-12-14','2026-12-15');
      return daySummary(items,'2026-12-14',currentUid,asOf).total;
    });
    assert.equal(cachedTotal,0);checks++;
    await page.evaluate(()=>{for(const key of fixtureStore.keys())if(key.startsWith('users/test-user/activities/'))fixtureStore.delete(key);fixtureNotify();});
    await page.waitForFunction(()=>document.querySelector('#recTbody').textContent.includes('Nessun record'));
    await page.locator('#recSearch').fill('ricerca su tabella vuota');checks++;

    await page.goto(base+'/pages/calendar.html',{waitUntil:'networkidle'});
    await page.evaluate(async()=>{
      fixtureStore.set('users/test-user/activities/eve',{activity:'Fine sessione',tag:'Work',timestamp:'2026-11-30T22:20'});
      fixtureStore.set('users/test-user/activities/night',{activity:'Lettura',tag:'Reading',timestamp:'2026-12-01T02:00'});
      viewMonth=new Date(2026,10,1);
      await renderCalendar();
      await selectDay('2026-11-30');
    });
    assert.equal(await page.evaluate(()=>calcDayHealth('2026-11-30').perTag.Reading),100);checks++;
    assert.match(await page.locator('#dayRecap').innerText(),/Reading \(1h 40m\)/);checks++;
    assert.equal(await page.locator('#actList .act-item').count(),1);checks++;
    await page.evaluate(()=>selectDay('2026-11-29'));
    assert.equal(await page.locator('.health-coverage').count(),0);checks++;
    await page.evaluate(async()=>{viewMonth=new Date(2026,11,1);await renderCalendar();await selectDay('2026-12-13');});
    assert.equal(await page.locator('.health-coverage').count(),0);checks++;
    await page.evaluate(()=>selectDay('2026-12-14'));
    assert.match(await page.locator('.health-coverage').innerText(),/automatico 24h/);checks++;
    assert.equal(await page.locator('#actList .act-item').count(),0);checks++;

    await page.evaluate(async()=>{viewMonth=new Date(2026,11,1);await renderCalendar();await selectDay('2026-12-11');});
    assert.equal(await page.locator('#dayRecap img').count(),0);checks++;
    await page.locator('#dayNote').fill('Nota salvata prima di cambiare mese');
    await page.locator('#nextMonth').click();
    await page.waitForFunction(()=>fixtureStore.get('users/test-user/notes/2026-12-11').content==='Nota salvata prima di cambiare mese');checks++;
    await page.evaluate(async()=>{viewMonth=new Date(2026,11,1);await renderCalendar();await selectDay('2026-12-11');fixtureWriteFailures.add('users/test-user/notes/2026-12-11');});
    await page.locator('#dayNote').fill('Bozza A da ritentare');
    await page.evaluate(()=>flushPendingNote());
    await page.waitForFunction(()=>noteDrafts.has('2026-12-11') && noteInFlight.size===0);
    await page.evaluate(()=>selectDay('2026-12-12'));
    await page.locator('#dayNote').fill('Nota B indipendente');
    await page.evaluate(()=>flushPendingNote());
    await page.waitForFunction(()=>fixtureStore.get('users/test-user/notes/2026-12-12')?.content==='Nota B indipendente');
    assert.equal(await page.evaluate(()=>noteDrafts.get('2026-12-11')),'Bozza A da ritentare');checks++;
    await page.evaluate(()=>{fixtureWriteFailures.clear();window.dispatchEvent(new Event('online'));});
    await page.waitForFunction(()=>fixtureStore.get('users/test-user/notes/2026-12-11').content==='Bozza A da ritentare' && noteDrafts.size===0);checks++;
    await page.evaluate(()=>{
      for(const date of ['2026-12-13','2026-12-14']){
        noteCache.delete(date); // The calendar checks above have already opened these dates.
        const path='users/test-user/notes/'+date;
        fixtureStore.set(path,{content:date,updatedAt:'2026-12-11T12:00:00Z'});
        fixtureDelayedReads.add(path);
      }
      selectedDate='2026-12-13';void loadDayNote(selectedDate);
      selectedDate='2026-12-14';void loadDayNote(selectedDate);
      fixtureReadResolvers.get('users/test-user/notes/2026-12-14')();
    });
    await page.waitForFunction(()=>document.querySelector('#dayNote').value==='2026-12-14');
    await page.evaluate(()=>fixtureReadResolvers.get('users/test-user/notes/2026-12-13')());
    assert.equal(await page.locator('#dayNote').inputValue(),'2026-12-14');checks++;

    await page.goto(base+'/pages/settings.html',{waitUntil:'networkidle'});
    await page.locator('#settingsContent').waitFor({state:'visible'});
    await page.evaluate(()=>SettingsService.saveSettings('test-user',{tagMappings:{}}));
    assert.equal(await page.evaluate(()=>Object.keys(fixtureStore.get('users/test-user/settings/preferences').tagMappings).length),0);checks++;

    await page.goto(base+'/pages/backup.html',{waitUntil:'networkidle'});
    await page.locator('#exportJSON').waitFor({state:'visible'});
    const downloadPromise=page.waitForEvent('download');
    await page.locator('#exportJSON').click();
    const download=await downloadPromise;
    const stream=await download.createReadStream();const chunks=[];for await(const chunk of stream)chunks.push(chunk);
    const backup=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    assert.equal(backup.docs.notes.length,1);assert.equal(backup.docs.settings.length,1);checks++;
    backup.docs.activities.push({id:'restored',data:{activity:'Ripristinata',tag:'Study',timestamp:'2026-12-11T15:00'}});
    await page.goto(base+'/pages/import.html',{waitUntil:'networkidle'});
    await page.locator('#fileInput').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
    await page.locator('#inspectButton').click();
    await page.locator('#importButton').click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Importazione completata'));
    assert.equal(await page.evaluate(()=>fixtureStore.get('users/test-user/activities/restored').activity),'Ripristinata');checks++;
    await context.close();
    await require('./session-flow.js')(browser,base);
    await require('./preferences-flow.js')(browser,base);
    await require('./wrapped-flow.js')(browser,base);
    assert.deepEqual(failures,[]);
    console.log(JSON.stringify({browser:browser.version(),checks,sessionFlow:'passed',preferencesFlow:'passed',wrappedFlow:'passed',backend:'local fixtures only',errors:failures},null,2));
  } finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error.stack);server.close();process.exitCode=1;});
