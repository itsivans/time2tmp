/* ===== Firebase config, theme, and utilities loaded from external files ===== */
/* See: js/config.js, js/utils.js, js/theme.js */

/* ===== Tag mapping (uses SettingsService) ===== */
// Tag categories are now loaded from Firestore via SettingsService
// This function delegates to SettingsService.getTagCategory()
function tagCategory(tag) {
  return SettingsService.getTagCategory(tag);
}

// For backward compatibility with gear panel
function getCustomMap() {
  const settings = SettingsService.getCachedSettings();
  return settings?.tagMappings || {};
}

// DEFAULT_TAGS constant for tag cloud (reference only)
const DEFAULT_TAGS = SettingsService.DEFAULT_TAGS.map(t => t.name);

/* ===== Utils ===== */
// $ is provided by utils.js
const dayStart = d => `${d}T00:00`;
const dayEnd   = d => `${d}T23:59:59`;
function todayYMD(){ const now=new Date(); const tz=-now.getTimezoneOffset(); return new Date(now.getTime()+tz*60000).toISOString().slice(0,10); }
const addDaysYMD = TimeData.shiftDate;
function fmtHM(m){ m=Math.round(m); const h=Math.floor(m/60),mm=m%60; if(h>0&&mm>0)return `${h}h ${mm}m`; if(h>0)return `${h}h`; return `${mm}m`; }

function col(uid){ return db.collection(`users/${uid}/activities`); }

/* ===== Extra Non Gestibile (local) =====
   Stored per-utente e per-data: { [uid]: { [yyyy-mm-dd]: [ {from:'HH:MM', to:'HH:MM', label:''}, ... ] } }
*/
function loadNgxFor(uid, ymd){
  try { return TimeData.extraNon(UserStorage.get('extra_non', uid, {}))[ymd] || []; }
  catch (_) { return []; }
}
function saveNgxFor(uid, ymd, arr){
  const all = UserStorage.get('extra_non', uid, {});
  UserStorage.set('extra_non', uid, TimeData.extraNon({...all, [ymd]: arr}));
}

function minsBetweenHHMM(from,to){
  const [fh,fm]=String(from||'').split(':').map(Number); const [th,tm]=String(to||'').split(':').map(Number);
  let a=fh*60+fm, b=th*60+tm; if(isNaN(a)||isNaN(b)) return 0; if(b<a) b+=1440; return Math.min(b-a,1440);
}
function clipNgxToDayMins(from,to){
  const [fh,fm]=String(from||'').split(':').map(Number); const [th,tm]=String(to||'').split(':').map(Number);
  let a=fh*60+fm, b=th*60+tm; if(isNaN(a)||isNaN(b)) return 0; if(b<a) b+=1440; return Math.max(0, Math.min(b,1440)-Math.max(0,a));
}

/* ===== Aggregazioni per grafici ===== */
function daySummary(items, ymd, uid, asOf){
  return TimeData.summarizeDay(items, ymd, tagCategory, loadNgxFor(uid, ymd), asOf);
}

function rankGest(perTag){
  const rows=Object.entries(perTag).filter(([tag])=>tagCategory(tag)!=='non');
  const total=rows.reduce((a,[,m])=>a+m,0); rows.sort((a,b)=>b[1]-a[1]); return {rows,total};
}
function percent(n,tot){ return tot>0?Math.round(100*n/tot):0; }

/* ===== Charts ===== */
let dailyDonut, perTrend;
function destroyChart(ch){ if(ch) ch.destroy(); }
function chartMotion(){
  return matchMedia('(prefers-reduced-motion: reduce)').matches?false:{duration:350,easing:'easeOutCubic'};
}

// Keep the final value available to assistive technology throughout the animation.
const counters = new WeakMap();
function showMetric(node,value,format) {
  cancelAnimationFrame(counters.get(node));
  const label=value===null?'—':format(value);
  const changed=node.textContent!==label;
  node.textContent=label;
  if(!changed || !value || document.hidden || !chartMotion())return;
  const number=document.createElement('span');
  number.setAttribute('aria-hidden','true');
  const accessible=document.createElement('span');
  accessible.className='metric-label';
  accessible.textContent=label;
  node.replaceChildren(accessible,number);
  const start=performance.now();
  function tick() {
    if(number.parentNode!==node)return;
    const progress=Math.min(1,(performance.now()-start)/300);
    if(progress>=1){node.textContent=label;return;}
    number.textContent=format(Math.round(value*(1-(1-progress)**3)));
    counters.set(node,requestAnimationFrame(tick));
  }
  tick();
}

async function renderDay(uid, ymd){
  if (!TimeData.validDate(ymd)) return;
  const {items, asOf}=await loadActivityWindow(col(uid), ymd, addDaysYMD(ymd,1));
  if (!signedIn(uid) || $('#dayPick').value !== ymd) return;
  const totals = daySummary(items, ymd, uid, asOf);
  const sleep = totals.perTag.Sleep || 0;
  $('#daySleep').textContent = sleep ? 'Sleep · ' + fmtHM(sleep) +
    (totals.automaticSleep ? ' (automatico ' + fmtHM(totals.automaticSleep) + ')' : '') : '';
  const perTag = totals.perTag;

  destroyChart(dailyDonut);
  dailyDonut=new Chart(document.getElementById('dailyDonut').getContext('2d'),{
    type:'doughnut',
    data:{ labels:['Produttivo','Neutro','Spreco'], datasets:[{ data:[totals.good,totals.neutral,totals.bad], backgroundColor:['#06c167','#6b7280','#ff2d55'] }]},
    options:{ animation:chartMotion(), responsive:true, maintainAspectRatio:false, cutout:'60%', plugins:{legend:{position:'bottom', labels:{boxWidth:10, font:{size:11}}}}}
  });

  showMetric($('#d_avail'),totals.avail,fmtHM);
  const rem = (ymd===todayYMD()) ? Math.max(0, Math.round((new Date().setHours(23,59,59,999)-Date.now())/60000)) : null;
  showMetric($('#d_remaining'),rem,fmtHM);
  showMetric($('#d_focus'),totals.avail?Math.round(100*totals.good/totals.avail):0,n=>n+'%');

  const gP=percent(totals.good,totals.avail), nP=percent(totals.neutral,totals.avail), bP=percent(totals.bad,totals.avail);
  $('#d_bar_good').style.width=gP+'%'; $('#d_bar_neut').style.width=nP+'%'; $('#d_bar_wast').style.width=bP+'%';

  const {rows,total}=rankGest(perTag); const tbody=$('#dailyRank'); tbody.innerHTML='';
  rows.forEach(([tag,min])=>{
    const cat=tagCategory(tag);
    const cls=(cat==='good'?'good':cat==='bad'?'bad':(cat==='non'?'':'neutral'));
    const pct=percent(min,total);
    tbody.innerHTML+=`<tr class="${cls}"><td>${escapeHtml(tag)}</td><td class="c">${fmtHM(min)}</td><td class="c">${pct}%</td></tr>`;
  });
}

/* ===== UI Non gestibile extra ===== */
function renderNgxUI(uid, ymd){
  const list = $('#ngxList');
  const arr = loadNgxFor(uid, ymd);
  if (!arr.length) { list.innerHTML = ''; return; }
  list.innerHTML = '';
  arr.forEach((b, i)=>{
    const el = document.createElement('span');
    el.className = 'chip';
    el.textContent = `${b.from}–${b.to}${b.label ? ' · '+b.label : ''}`;
    const del = document.createElement('button');
    del.textContent = '×';
    del.title = 'Rimuovi';
    del.addEventListener('click', ()=>{
      const cur = loadNgxFor(uid, ymd); cur.splice(i,1); saveNgxFor(uid, ymd, cur);
      renderNgxUI(uid, ymd); renderDay(uid, ymd);
    });
    el.appendChild(del);
    list.appendChild(el);
  });
}
function bindNgxControls(){
  $('#ngxAdd').addEventListener('click', ()=>{
    const from = $('#ngxFrom').value;
    const to   = $('#ngxTo').value;
    const label= ($('#ngxLabel').value||'').trim();
    if (!from || !to) { alert('Inserisci orari Da/A'); return; }
    const ymd = $('#dayPick').value;
    const arr = loadNgxFor(currentUid, ymd);
    if (label.length > 200 || arr.length >= 100) { alert('Massimo 100 intervalli e 200 caratteri per etichetta.'); return; }
    arr.push({ from, to, label });
    saveNgxFor(currentUid, ymd, arr);
    $('#ngxLabel').value='';
    renderNgxUI(currentUid, ymd);
    renderDay(currentUid, ymd);
  });
}

/* ===== Periodo ===== */
let periodRequest=0;
async function renderPeriod(uid){
  if (!uid || auth.currentUser?.uid !== uid) return;
  const request=++periodRequest;
  const type=$('#perType').value;
  const endYmd=$('#perEnd').value||todayYMD();
  if (!TimeData.validDate(endYmd)) return;
  const startYmd=(type==='week')?addDaysYMD(endYmd,-6):(type==='month'?`${endYmd.slice(0,7)}-01`:`${endYmd.slice(0,4)}-01-01`);
  const valid=()=>request===periodRequest && uid===currentUid && auth.currentUser?.uid===uid;
  let windowData;
  try {
    windowData=await loadActivityWindow(col(uid), startYmd, addDaysYMD(endYmd,1),true);
  } catch (_) {
    if(valid()) {
      SessionView.reset();
      $('#sessionResults').textContent='Periodo non disponibile. Riprova quando sei online.';
    }
    return;
  }
  if (!valid() || ($('#perEnd').value || todayYMD()) !== endYmd || $('#perType').value !== type) return;
  const {items, asOf}=windowData;

  const byDate=new Map();
  for (const row of items) {
    const key=row.timestamp.slice(0,10);
    if (!byDate.has(key)) byDate.set(key,[]);
    byDate.get(key).push(row);
  }
  const days=[], serGood=[],serNeutral=[],serBad=[], perTagAll=Object.create(null);
  const automatic=[];
  let automaticSleep=0;
  for(let d=startYmd; d<=endYmd; d=addDaysYMD(d,1)){
    days.push(d);
    const rows = byDate.get(d) || [];
    const next = byDate.get(addDaysYMD(d,1))?.[0];
    const t=daySummary(next ? [...rows,next] : rows,d,uid,asOf);
    automaticSleep += t.automaticSleep;
    automatic.push(...t.automaticParts);
    const perTag=t.perTag;
    serGood.push(percent(t.good,t.avail)); serNeutral.push(percent(t.neutral,t.avail)); serBad.push(percent(t.bad,t.avail));
    for (const [tag,min] of Object.entries(perTag)){ if(tagCategory(tag)!=='non') perTagAll[tag]=(perTagAll[tag]||0)+min; }
  }

  SessionView.update(items,startYmd,endYmd,automatic,!asOf);
  $('#editPeriod').textContent=$('#sessionDates').textContent+' · Cambia periodo';
  $('#periodSleep').textContent = automaticSleep ? 'Sleep automatico nel periodo · ' + fmtHM(automaticSleep) : '';
  destroyChart(perTrend);
  perTrend=new Chart(document.getElementById('perTrend').getContext('2d'),{
    type:'line',
    data:{ labels:days.map((_,i)=>i+1),
      datasets:[
        {label:'Produttivo', data:serGood, borderColor:'#06c167', backgroundColor:'transparent', tension:.3, pointRadius:0, borderWidth:2},
        {label:'Neutro',     data:serNeutral, borderColor:'#6b7280', backgroundColor:'transparent', tension:.3, pointRadius:0, borderWidth:2},
        {label:'Spreco',     data:serBad, borderColor:'#ff2d55', backgroundColor:'transparent', tension:.3, pointRadius:0, borderWidth:2}
      ]},
    options:{ animation:chartMotion(), responsive:true, maintainAspectRatio:false, plugins:{legend:{display:false}}, scales:{ y:{ beginAtZero:true, max:100 } } }
  });

  const entries=Object.entries(perTagAll).sort((a,b)=>b[1]-a[1]);
  const total=entries.reduce((a,[,m])=>a+m,0);
  const tbody=$('#perRank'); tbody.innerHTML='';
  entries.forEach(([tag,min])=>{
    const cat=tagCategory(tag);
    const cls=(cat==='good'?'good':cat==='bad'?'bad':(cat==='non'?'':'neutral'));
    const pct=percent(min,total);
    tbody.innerHTML+=`<tr class="${cls}"><td>${escapeHtml(tag)}</td><td class="c">${fmtHM(min)}</td><td class="c">${pct}%</td></tr>`;
  });
}

/* ===================== TABELLA ATTIVITÀ ===================== */
function toLocalDate(iso){
  if (!iso) return '';
  const [y,m,d] = iso.slice(0,10).split('-');
  return `${d}-${m}-${y}`;
}
function toLocalTime(iso){ return iso? iso.slice(11,16):''; }

let currentUid=null;
let accountVersion=0,recordRequest=0;
const signedIn=uid=>!!uid && uid===currentUid && auth.currentUser?.uid===uid;

/* Segmented modes */
let recMode='today';     // today|yesterday|last5|last20|range
let recUnsub=null;       // for realtime
let recLastDoc=null;     // paging
let recHasMore=false;
let recRange={start:null,end:null};
const PAGE_FIRST=10, PAGE_NEXT=10;

function setActiveSeg(mode){
  recMode=mode;
  document.querySelectorAll('.segbtn').forEach(b=> b.classList.toggle('active', b.dataset.mode===mode));
  // abilita controlli intervallo solo in 'range'
  const dis = (mode!=='range');
  ['recStart','recEnd','recShow'].forEach(id=>{
    const el=document.getElementById(id);
    el.disabled = dis;
    el.style.opacity = dis ? 0.66 : 1;
  });
}

function rowHTML(r){
  return `
    <tr data-id="${escapeHtml(String(r.id || ''))}">
      <td>${escapeHtml(TimeData.validTimestamp(r.timestamp) ? toLocalDate(r.timestamp) : 'Data non valida')}</td>
      <td>${escapeHtml(TimeData.validTimestamp(r.timestamp) ? toLocalTime(r.timestamp) : '')}</td>
      <td>${escapeHtml(r.tag || '')}</td>
      <td>${escapeHtml(r.activity || '')}${['in','out'].includes(r.direction) ? ' · ' + r.direction.toUpperCase() : ''}</td>
      <td class="actionsCell">
        <span class="actions">
          <button class="iconBtn edit" title="Modifica">✏️</button>
          <button class="iconBtn del"  title="Elimina">🗑️</button>
        </span>
      </td>
    </tr>`;
}
function setTableLoading(){ $('#recTbody').innerHTML='<tr><td class="c muted" colspan="5"><span class="time-busy" role="status" aria-label="Caricamento attività"></span></td></tr>'; }
function setTableEmpty(){ $('#recTbody').innerHTML=`<tr><td class="c muted" colspan="5">Nessun record.</td></tr>`; }

/* Helpers query */
function qToday(uid){
  const ymd=todayYMD();
  return col(uid).where('timestamp','>=',dayStart(ymd)).where('timestamp','<=',dayEnd(ymd)).orderBy('timestamp','desc');
}
function qYesterday(uid){
  const ymd=todayYMD(); const y=addDaysYMD(ymd,-1);
  return col(uid).where('timestamp','>=',dayStart(y)).where('timestamp','<',dayStart(addDaysYMD(y,1))).orderBy('timestamp','desc');
}
function qLastN(uid,n){ return col(uid).orderBy('timestamp','desc').limit(n); }
function qRange(uid, startYmd, endYmd){
  return col(uid).where('timestamp','>=',dayStart(startYmd)).where('timestamp','<=',dayEnd(endYmd)).orderBy('timestamp','desc');
}

/* Render modes */
function cleanupRealtime(){ recordRequest++; if(recUnsub){ recUnsub(); recUnsub=null; } }
function beginRecords(){
  cleanupRealtime();
  const ticket=recordRequest, uid=currentUid;
  return ()=>ticket===recordRequest && signedIn(uid);
}

function showToday(){
  const valid=beginRecords();
  if(!valid()) return;
  setTableLoading();
  const q=qToday(currentUid);
  recUnsub=q.onSnapshot(snap=>{
    if(!valid()) return;
    const body=$('#recTbody'); body.innerHTML='';
    let count=0;
    snap.forEach(doc=>{ const d=doc.data(); count++; body.insertAdjacentHTML('beforeend', rowHTML({...d, id:doc.id})); });
    if(!count) setTableEmpty();
    $('#recCount').textContent=`(${count})`;
    recHasMore=false; $('#loadMore').disabled=true;
  });
}
async function showYesterday(){
  const valid=beginRecords();
  if(!valid()) return;
  setTableLoading();
  const snap=await qYesterday(currentUid).get();
  if(!valid()) return;
  const body=$('#recTbody'); body.innerHTML='';
  let count=0; snap.forEach(doc=>{ body.insertAdjacentHTML('beforeend', rowHTML({...doc.data(), id:doc.id})); count++; });
  if(!count) setTableEmpty();
  $('#recCount').textContent=`(${count})`;
  recHasMore=false; $('#loadMore').disabled=true;
}
async function showLastN(n){
  const valid=beginRecords();
  if(!valid()) return;
  setTableLoading();
  const snap=await qLastN(currentUid,n).get();
  if(!valid()) return;
  const body=$('#recTbody'); body.innerHTML='';
  let count=0; snap.forEach(doc=>{ body.insertAdjacentHTML('beforeend', rowHTML({...doc.data(), id:doc.id})); count++; });
  if(!count) setTableEmpty();
  $('#recCount').textContent=`(${count})`;
  recHasMore=false; $('#loadMore').disabled=true;
}
async function showRange(firstLoad=true){
  const valid=beginRecords();
  if(!valid()) return;
  const start=$('#recStart').value || todayYMD();
  const end=$('#recEnd').value || $('#recStart').value || todayYMD();
  recRange={start,end};
  if(firstLoad){ setTableLoading(); recLastDoc=null; }
  let q=qRange(currentUid,start,end).limit(firstLoad?PAGE_FIRST:PAGE_NEXT);
  if(recLastDoc) q=q.startAfter(recLastDoc);
  const snap=await q.get();
  if(!valid()) return;
  if(firstLoad){
    const body=$('#recTbody'); body.innerHTML='';
    if(snap.empty){ setTableEmpty(); $('#recCount').textContent='(0)'; recHasMore=false; $('#loadMore').disabled=true; return; }
    snap.forEach(doc=> body.insertAdjacentHTML('beforeend', rowHTML({...doc.data(), id:doc.id})));
  }else{
    const body=$('#recTbody');
    if(snap.empty){ recHasMore=false; $('#loadMore').disabled=true; return; }
    snap.forEach(doc=> body.insertAdjacentHTML('beforeend', rowHTML({...doc.data(), id:doc.id})));
  }
  recLastDoc = snap.docs[snap.docs.length-1] || null;
  recHasMore = !!recLastDoc; $('#loadMore').disabled=!recHasMore;
  const cur = document.querySelectorAll('#recTbody tr').length;
  $('#recCount').textContent = `(${cur}${recHasMore?'+':''})`;
}

/* Ricerca live (client-side sui record in DOM) */
$('#recSearch').addEventListener('input', ()=>{
  const q=($('#recSearch').value||'').toLowerCase();
  const rows=[...document.querySelectorAll('#recTbody tr')];
  let vis=0; rows.forEach(tr=>{
    const tds=[...tr.children];
    if(tds.length < 4) return;
    const text=(tds[2].textContent+' '+tds[3].textContent).toLowerCase();
    const show=!q || text.includes(q);
    tr.style.display = show? '' : 'none';
    if(show) vis++;
  });
  $('#recCount').textContent = `(${vis}${recHasMore?'+':''})`;
});

/* Azioni tabella -> overlay */
let currentEditId=null;
function bindTableActions(){
  $('#recTbody').addEventListener('click', async (e)=>{
    const btn=e.target.closest('button'); if(!btn) return;
    const tr=e.target.closest('tr'); const id=tr?.dataset?.id;
    const uid=currentUid;
    if(!id || !signedIn(uid)) return;
    if(btn.classList.contains('edit')){
      openEdit(id);
    }else if(btn.classList.contains('del')){
      if(!confirm('Eliminare definitivamente questo record?')) return;
      try{
        await col(uid).doc(id).delete();
        if(!signedIn(uid)) return;
        tr.remove(); if(!document.querySelector('#recTbody tr')) setTableEmpty();
        void renderAll();
        const cur = parseInt(($('#recCount').textContent.match(/\d+/)||[0])[0],10)||1;
        $('#recCount').textContent = `(${Math.max(0,cur-1)}${recHasMore?'+':''})`;
      }catch(err){ alert('Errore eliminazione: '+err.message); }
    }
  });
}

/* ===== Overlay ===== */
const overlay=$('#editOverlay');
function fillTagSuggestions(extraSet){
  const dl=$('#tagSuggestions'); dl.innerHTML='';
  const customMap = getCustomMap();
  const all = new Set([...DEFAULT_TAGS, ...Object.keys(customMap), ...(extraSet||[])]);
  Array.from(all).sort((a,b)=>a.localeCompare(b)).forEach(t=>{
    const opt=document.createElement('option'); opt.value=t; dl.appendChild(opt);
  });
}

async function openEdit(id){
  const uid=currentUid;
  if(!signedIn(uid)) return;
  currentEditId=id;
  try{
    const snap=await col(uid).doc(id).get();
    if(!signedIn(uid) || currentEditId!==id) return;
    if(!snap.exists) return alert('Documento non trovato.');
    const d=snap.data();
    $('#editActivity').disabled=$('#editTag').disabled=TimeData.isStart({...d,id});
    $('#editActivity').value = d.activity||'';
    $('#editTag').value      = d.tag||'';
    $('#editDateTime').value = (d.timestamp||'').slice(0,16);
    overlay.classList.add('show'); overlay.setAttribute('aria-hidden','false');
    $('#editActivity').focus();
  }catch(e){ alert('Errore apertura: '+e.message); }
}
function closeEdit(){
  currentEditId=null;
  overlay.classList.remove('show'); overlay.setAttribute('aria-hidden','true');
}
async function saveEdit(){
  if(!currentEditId) return;
  const activity=$('#editActivity').value.trim();
  const tag=$('#editTag').value.trim();
  const ts=$('#editDateTime').value;
  if(!activity||!tag||!ts) return alert('Compila attività, tag e data/ora.');
  try{
    const id = currentEditId;
    const uid = currentUid;
    const ref = col(uid).doc(id);
    const existing = await ref.get();
    if(!signedIn(uid) || currentEditId!==id) return;
    await ref.set(TimeData.activity({...existing.data(), activity, tag, timestamp: ts}));
    if(!signedIn(uid) || currentEditId!==id) return;
    closeEdit();
    void renderAll();
    // aggiorna DOM (se la riga è presente)
    const tr=document.querySelector(`tr[data-id="${CSS.escape(id)}"]`);
    if(tr){
      const [y,m,d] = ts.slice(0,10).split('-');
      tr.children[0].textContent = `${d}-${m}-${y}`;
      tr.children[1].textContent = ts.slice(11,16);
      tr.children[2].textContent = tag;
      tr.children[3].textContent = activity;
    }
  }catch(e){ alert('Errore salvataggio: '+e.message); }
}
async function deleteFromOverlay(){
  const uid=currentUid;
  if(!currentEditId || !signedIn(uid)) return;
  if(!confirm('Eliminare definitivamente questo record?')) return;
  try{
    const id = currentEditId;
    await col(uid).doc(id).delete();
    if(!signedIn(uid) || currentEditId!==id) return;
    const tr=document.querySelector(`tr[data-id="${CSS.escape(id)}"]`);
    if(tr) tr.remove();
    if(!document.querySelector('#recTbody tr')) setTableEmpty();
    closeEdit();
    void renderAll();
  }catch(e){ alert('Errore eliminazione: '+e.message); }
}

/* ===== Tag cloud (mapping helper) ===== */
async function buildTagCloud(uid){
  if(!signedIn(uid)) return;
  const cloudEl=$('#tagCloud'); cloudEl.innerHTML=`<span class="pill muted">Scansione…</span>`;
  const customMap = getCustomMap();
  const seen=new Set(DEFAULT_TAGS);
  try{
    const snap=await col(uid).orderBy('timestamp','desc').limit(500).get();
    if(!signedIn(uid)) return;
    WrappedView.discover(snap);
    snap.forEach(doc=>{ if(TimeData.isStart({...doc.data(),id:doc.id}))return; const value=doc.data().tag; const t=typeof value==='string'?value.trim():''; if(t) seen.add(t); });
  }catch(e){ console.warn('Tag cloud read error', e.message); }
  if(!signedIn(uid)) return;
  const tags=Array.from(seen).sort((a,b)=>a.localeCompare(b));
  cloudEl.innerHTML=''; if(!tags.length){ cloudEl.innerHTML=`<span class="pill muted">Nessun tag</span>`; return; }
  tags.forEach(tag=>{
    const mapped=customMap[tag];
    const pill=document.createElement('span'); pill.className='pill'+(mapped?'':' warn');
    pill.textContent=tag+(mapped?` → ${mapped}`:''); pill.title=mapped?`Mappato ${mapped}`:'Clicca per mappare';
    pill.addEventListener('click',()=>{ $('#tagName').value=tag; $('#tagCat').focus(); });
    cloudEl.appendChild(pill);
  });
  // suggestions per overlay
  fillTagSuggestions(tags);
}

/* ===== Barra avanzamento giornata (live per oggi) ===== */
let progTimer = null;
function dayProgress(ymd){
  const fill = $('#d_prog_fill');
  const lab  = $('#d_prog_label');
  const today = todayYMD();
  if (ymd !== today) {
    fill.style.width = '100%';
    lab.textContent = '100%';
    if (progTimer) { clearInterval(progTimer); progTimer = null; }
    return;
  }
  function tick(){
    const now = new Date();
    const start = new Date(now); start.setHours(0,0,0,0);
    const end   = new Date(now); end.setHours(23,59,59,999);
    const perc  = Math.max(0, Math.min(100, Math.round(((now - start) / (end - start))*100 )));
    fill.style.width = perc + '%';
    lab.textContent  = perc + '%';
  }
  tick();
  if (progTimer) clearInterval(progTimer);
  progTimer = setInterval(tick, 60*1000);
}

function clearAccount(){
  currentUid=null;
  periodRequest++;
  cleanupRealtime();
  recLastDoc=null;recHasMore=false;
  WrappedView.reset();
  SessionView.reset();
  SettingsService.cleanupSettings();
  closeEdit();
  destroyChart(dailyDonut); destroyChart(perTrend);
  dailyDonut=perTrend=null;
  for(const id of ['userLabel','recCount','recTbody','dailyRank','perRank','ngxList','mapList','tagCloud',
      'tagSuggestions','daySleep','periodSleep','d_avail','d_remaining','d_focus']){
    document.getElementById(id).replaceChildren();
  }
  for(const id of ['editActivity','editTag','editDateTime','tagName','recSearch','ngxLabel','ngxFrom','ngxTo']){
    document.getElementById(id).value='';
  }
  for(const id of ['d_bar_good','d_bar_neut','d_bar_wast']) document.getElementById(id).style.width='0%';
}
window.addEventListener('pageshow',e=>{ if(e.persisted){clearAccount(); location.reload();} });

/* ===== Boot ===== */
document.addEventListener('DOMContentLoaded', ()=>{
  const t=todayYMD(); $('#dayPick').value=t; $('#perEnd').value=t; $('#recStart').value=t; $('#recEnd').value=t;

  // Initialize network detection (online/offline indicator)
  initNetworkDetection();

  auth.onAuthStateChanged(async u=>{
    if(auth.currentUser?.uid !== u?.uid) return;
    const version=++accountVersion;
    clearAccount();
    await window.firebaseReady;
    if(version!==accountVersion || auth.currentUser?.uid !== u?.uid) return;
    if(!u){
      const destination=/^#wrapped(?:\/\d{4}-\d{2})?$/.test(location.hash)?location.hash:'';
      location.replace('../index.html'+destination);
      return;
    }
    currentUid=u.uid; $('#userLabel').textContent=u.email||u.uid;
    WrappedView.start(u.uid);

    // Load user settings first (for tag categories)
    await SettingsService.loadSettings(u.uid, () => {
      if(version!==accountVersion || !signedIn(u.uid)) return;
      // Re-render when settings change (real-time sync)
      renderAll();
      renderMapList();
      if($('#gearPanel').classList.contains('show')) buildTagCloud(u.uid);
    });
    if(version!==accountVersion || !signedIn(u.uid)) return;

    renderMapList();
    buildTagCloud(u.uid);
    await renderAll();
    if(version!==accountVersion || !signedIn(u.uid)) return;
    setActiveSeg('today'); showToday(); // default
  });

  document.querySelectorAll('.segbtn').forEach(b=>{
    b.addEventListener('click', ()=>{
      if(!signedIn(currentUid)) return;
      setActiveSeg(b.dataset.mode);
      if(recMode==='today') showToday();
      else if(recMode==='yesterday') showYesterday();
      else if(recMode==='last5') showLastN(5);
      else if(recMode==='last20') showLastN(20);
      else if(recMode==='range') showRange(true);
    });
  });

  // navigazione giorno grafici
  $('#prevDay').addEventListener('click', ()=>{ $('#dayPick').value=addDaysYMD($('#dayPick').value,-1); renderAll(); });
  $('#nextDay').addEventListener('click', ()=>{ $('#dayPick').value=addDaysYMD($('#dayPick').value, 1); renderAll(); });
  $('#dayPick').addEventListener('change', renderAll);

  // periodo grafici
  $('#perApply').addEventListener('click', ()=>{
    if(!$('#perEnd').reportValidity()) return;
    if(!$('#sessionRange').hidden) $('#sessionPeriod').click();
    renderPeriod(currentUid);
  });
  $('#editPeriod').addEventListener('click', ()=>{
    if($('#sessionRange').hidden) $('#sessionPeriod').click();
    $('#sessionExplorer').scrollIntoView();
    $('#perType').focus({preventScroll:true});
  });

  // gear panel
  const renderMapList = ()=>{
    const box=$('#mapList'); box.innerHTML='';
    const customMap = getCustomMap();
    const entries=Object.entries(customMap);
    if(!entries.length){ box.innerHTML=`<span class="pill muted">Nessuna mappatura personalizzata</span>`; return; }
    entries.forEach(([tag,cat])=>{
      const color = cat==='good'?'var(--good)':cat==='bad'?'var(--bad)':cat==='non'?'var(--warn)':'var(--neutral)';
      box.innerHTML += `<span class="pill" style="border-color:${color}; color:${color}">${escapeHtml(tag)} → ${escapeHtml(cat)}</span>`;
    });
  };
  renderMapList();
  $('#openGear').addEventListener('click', ()=>{
    const p=$('#gearPanel'); const open=!p.classList.contains('show');
    p.classList.toggle('show', open); p.setAttribute('aria-hidden', open?'false':'true');
    if(open) buildTagCloud(currentUid);
  });
  $('#saveMap').addEventListener('click', async ()=>{
    const name=String($('#tagName').value||'').trim(); if(!name) return;
    const cat=$('#tagCat').value;
    try {
      // Check if it's a default tag or custom
      const defaultTag = SettingsService.DEFAULT_TAGS.find(t => t.name === name);
      if (defaultTag) {
        await SettingsService.updateTag(currentUid, name, cat, true);
      } else {
        // Check if custom tag exists
        const allTags = SettingsService.getAllTags();
        const exists = allTags.find(t => t.name === name);
        if (exists && !exists.isDefault) {
          await SettingsService.updateTag(currentUid, name, cat, false);
        } else if (!exists) {
          await SettingsService.addCustomTag(currentUid, name, cat);
        } else {
          await SettingsService.updateTag(currentUid, name, cat, true);
        }
      }
      $('#tagName').value=''; renderMapList(); renderAll(); buildTagCloud(currentUid);
      showToast('✅ Tag aggiornato');
    } catch(e) {
      showToast('❌ ' + e.message);
    }
  });
  $('#resetMap').addEventListener('click', async ()=>{
    if(!confirm('Cancellare tutte le mappature personalizzate?')) return;
    try {
      await SettingsService.saveSettings(currentUid, { tagMappings: {}, tags: { custom: [], showDefaults: true } });
      renderMapList(); renderAll(); buildTagCloud(currentUid);
      showToast('✅ Mappature resettate');
    } catch(e) {
      showToast('❌ ' + e.message);
    }
  });

  // tabella
  bindTableActions();
  $('#recShow').addEventListener('click', ()=>{ if(recMode!=='range'){ setActiveSeg('range'); } showRange(true); });
  $('#loadMore').addEventListener('click', ()=>{ if(recMode==='range' && recHasMore) showRange(false); });

  // overlay events
  $('#cancelEditBtn').addEventListener('click', closeEdit);
  $('#saveEditBtn').addEventListener('click', saveEdit);
  $('#deleteEditBtn').addEventListener('click', deleteFromOverlay);
  $('#editOverlay').addEventListener('click', (e)=>{ if(e.target.id==='editOverlay') closeEdit(); });
  // scorciatoie tastiera nella modal
  document.addEventListener('keydown', (e)=>{
    if(overlay.classList.contains('show')){
      if(e.key==='Escape'){ e.preventDefault(); closeEdit(); }
      if((e.key==='s' && (e.metaKey||e.ctrlKey)) || e.key==='Enter'){
        e.preventDefault(); saveEdit();
      }
    }
  });

  // pannello Non gestibile extra
  bindNgxControls();
});

/* ===== Orchestrator grafici ===== */
async function renderAll(){
  const ymd=$('#dayPick').value;
  const loading=$('#loading');
  loading.innerHTML='<span class="time-busy" aria-label="Caricamento statistiche"></span>';
  const uid=currentUid;
  if(!uid || auth.currentUser?.uid!==uid) return;
  const marker=loading.firstChild;
  try {
    await Promise.all([renderDay(uid, ymd),renderPeriod(uid)]);
  } catch(error) {
    if(marker===loading.firstChild && signedIn(uid)){
      loading.textContent='Statistiche non disponibili. Riprova.';
      $('#sessionResults .time-busy')?.replaceWith('Sessioni non disponibili.');
    }
    return;
  }
  if(marker!==loading.firstChild)return;
  if(uid!==currentUid || auth.currentUser?.uid!==uid || $('#dayPick').value!==ymd) return;
  renderNgxUI(currentUid, ymd);
  dayProgress(ymd);
  loading.replaceChildren();
}

// Initialize UI enhancements with pull-to-refresh
  initUIEnhancements({
    onRefresh: async () => {
      if (currentUid) {
        await renderAll();
        showToast('✅ Aggiornato');
      }
    }
  });
