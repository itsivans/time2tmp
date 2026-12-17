/* ===== Calendar Page Logic ===== */

const MONTHS_IT = ['Gennaio','Febbraio','Marzo','Aprile','Maggio','Giugno',
                   'Luglio','Agosto','Settembre','Ottobre','Novembre','Dicembre'];
const NOTE_DEBOUNCE = 1000;
const MAX_NOTE = 5000;

let currentUid = null;
let viewMonth = new Date();       // month being displayed
let selectedDate = null;          // YYYY-MM-DD or null
const actCache = new Map();       // Month plus the first closing event on the following date
const noteCache = new Map();      // "YYYY-MM-DD" -> "content"
const noteDaysCache = new Map();  // "YYYY-MM" -> Set<"YYYY-MM-DD"> (days with notes)
let noteTimer = null;
let monthPreferences;

/* ===== Firestore helpers ===== */
function actCol(uid){ return db.collection(`users/${uid}/activities`); }
function noteCol(uid){ return db.collection(`users/${uid}/notes`); }

/* ===== Fetch activities for a month (cached) ===== */
async function loadMonthActivities(monthKey){
  const uid = currentUid;
  if(actCache.has(monthKey)) return actCache.get(monthKey).items;

  const [y, m] = monthKey.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const end = TimeData.shiftDate(monthKey + '-01', lastDay);
  const result = await safeFirebaseCall(
    () => loadActivityWindow(actCol(uid), monthKey + '-01', end),
    'Errore caricamento attività'
  );
  if (uid !== currentUid || !result) return [];
  actCache.set(monthKey, result);
  return result.items;
}

/* ===== Fetch which days in a month have notes ===== */
async function loadMonthNoteDays(monthKey){
  const uid = currentUid;
  if(noteDaysCache.has(monthKey)) return noteDaysCache.get(monthKey);

  const [y, m] = monthKey.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const startId = `${monthKey}-01`;
  const endId   = `${monthKey}-${String(lastDay).padStart(2,'0')}`;

  try {
    const snap = await noteCol(uid)
      .where(firebase.firestore.FieldPath.documentId(), '>=', startId)
      .where(firebase.firestore.FieldPath.documentId(), '<=', endId + '\uf8ff')
      .get();
    const days = new Set();
    snap.forEach(d=>{ if(d.data().content) days.add(d.id); });
    if(uid !== currentUid) return new Set();
    noteDaysCache.set(monthKey, days);
    return days;
  } catch(e) {
    // Graceful fallback if notes collection doesn't exist or rules not deployed yet
    console.warn('Notes query failed (rules may not be deployed yet):', e.code);
    const empty = new Set();
    noteDaysCache.set(monthKey, empty);
    return empty;
  }
}

/* ===== Day Health Calculation ===== */
/**
 * Calculates the health of a day based on time spent in each tag category.
 * Time blocks are measured from one activity to the next.
 * The first tag of the following day also closes the previous evening.
 * Returns { good, bad, neutral, non, total, health } in minutes.
 * health = 'good' | 'bad' | 'neutral' | null (not enough data)
 */
function calcDayHealth(dateStr){
  const month = actCache.get(dateStr.slice(0,7));
  if (!month) return null;
  const {items:all, asOf} = month;
  let extra = [];
  try { extra = TimeData.extraNon(UserStorage.get('extra_non', currentUid, {}))[dateStr] || []; } catch (_) {}
  const summary = TimeData.summarizeDay(all, dateStr, tag => SettingsService.getTagCategory(tag), extra, asOf);
  return summary.total > 0 ? summary : null;
}

/* ===== Render Calendar Grid ===== */
async function renderCalendar(){
  const uid = currentUid;
  if(!uid || auth.currentUser?.uid!==uid)return;
  const y = viewMonth.getFullYear();
  const m = viewMonth.getMonth(); // 0-based
  const monthKey = `${y}-${String(m+1).padStart(2,'0')}`;

  $('#monthLabel').textContent = `${MONTHS_IT[m]} ${y}`;

  const grid = $('#calDays');
  if(!actCache.has(monthKey) || !noteDaysCache.has(monthKey)){
    const cells=Math.ceil((new Date(y,m,1).getDay()+new Date(y,m+1,0).getDate())/7)*7;
    grid.setAttribute('aria-busy','true');
    grid.replaceChildren(...Array.from({length:cells},()=>document.createElement('i')));
  }
  const [activities, noteDays] = await Promise.all([
    loadMonthActivities(monthKey),
    loadMonthNoteDays(monthKey),
    monthPreferences
  ]);
  if(uid !== currentUid || auth.currentUser?.uid!==uid || viewMonth.getFullYear() !== y || viewMonth.getMonth() !== m) return;
  grid.removeAttribute('aria-busy');

  // Build a Set of dates with activities
  const actDays = new Set();
  activities.forEach(a=>{ if(!TimeData.isStart(a)) actDays.add(a.timestamp.slice(0,10)); });

  const firstDay = new Date(y, m, 1).getDay(); // 0=Sun
  const daysInMonth = new Date(y, m+1, 0).getDate();
  const today = todayYMD();

  grid.innerHTML = '';

  // Previous month trailing days
  const prevLast = new Date(y, m, 0).getDate();
  for(let i = firstDay - 1; i >= 0; i--){
    grid.appendChild(makeCell(prevLast - i, true));
  }

  // Current month
  for(let d = 1; d <= daysInMonth; d++){
    const dateStr = `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const hasAct  = actDays.has(dateStr);
    const hasNote = noteDays.has(dateStr);
    const isToday = dateStr === today;
    const isSel   = dateStr === selectedDate;
    const health  = hasAct ? calcDayHealth(dateStr) : null;
    grid.appendChild(makeCell(d, false, dateStr, hasAct, hasNote, isToday, isSel, health));
  }

  // Next month leading days
  const totalCells = firstDay + daysInMonth;
  const rows = Math.ceil(totalCells / 7);
  const fill = rows * 7 - totalCells;
  for(let d = 1; d <= fill; d++){
    grid.appendChild(makeCell(d, true));
  }
}

function makeCell(num, isOther, dateStr, hasAct, hasNote, isToday, isSel, health){
  const cell = document.createElement('div');
  cell.className = 'day-cell';
  if(isOther) cell.classList.add('other');
  if(isToday) cell.classList.add('today');
  if(isSel) cell.classList.add('selected');
  if(health) cell.classList.add('health-' + health.health);

  const n = document.createElement('div');
  n.className = 'day-num';
  n.textContent = num;
  cell.appendChild(n);

  const dots = document.createElement('div');
  dots.className = 'day-dots';
  if(hasAct){ const d=document.createElement('div'); d.className='dot act'; dots.appendChild(d); }
  if(hasNote){ const d=document.createElement('div'); d.className='dot note'; dots.appendChild(d); }
  cell.appendChild(dots);

  if(!isOther && dateStr){
    cell.addEventListener('click', ()=> selectDay(dateStr));
  }
  return cell;
}

/* ===== Day Selection ===== */
async function selectDay(dateStr){
  flushPendingNote();
  selectedDate = dateStr;

  // Update grid selection
  $$('.day-cell').forEach(c=> c.classList.remove('selected'));
  // Find and select the clicked cell
  $$('.day-cell:not(.other)').forEach(c=>{
    const num = parseInt(c.querySelector('.day-num').textContent);
    const [,, day] = dateStr.split('-').map(Number);
    if(num === day) c.classList.add('selected');
  });

  // Show detail panel
  const panel = $('#dayDetail');
  panel.classList.remove('hidden');

  // Format date header
  const dt = new Date(dateStr + 'T12:00:00');
  const formatted = dt.toLocaleDateString('it-IT', {weekday:'long', day:'numeric', month:'long', year:'numeric'});
  $('#detailDate').textContent = formatted.charAt(0).toUpperCase() + formatted.slice(1);

  // Render activities + health summary + recap
  renderDayActivities(dateStr);
  renderDayHealth(dateStr);
  generateDayRecap(dateStr);

  // Load note
  await loadDayNote(dateStr);

  // Scroll to detail
  if(selectedDate===dateStr)panel.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth', block:'nearest'});
}

/* ===== Render Activities for Selected Day ===== */
function renderDayActivities(dateStr){
  $('#completeDay').hidden = dateStr > todayYMD();
  $('#completeDay').href = '../index.html#recupera/' + dateStr;
  const monthKey = dateStr.slice(0,7);
  const all = actCache.get(monthKey)?.items || [];
  const dayActs = all.filter(a=> a.timestamp.startsWith(dateStr) && !TimeData.isStart(a));

  const list = $('#actList');

  if(dayActs.length === 0){
    const empty = document.createElement('div');
    empty.className = 'act-empty';
    empty.textContent = actCache.has(monthKey) ? 'Nessuna attività registrata' : 'Attività non disponibili';
    list.replaceChildren(empty);
    return;
  }

  list.innerHTML = '';
  dayActs.forEach((act,index)=>{
    const item = document.createElement('div');
    item.className = 'act-item';
    item.style.setProperty('--arrival',Math.min(index,5)*24+'ms');

    const time = document.createElement('span');
    time.className = 'act-time';
    time.textContent = act.timestamp.slice(11,16);

    const name = document.createElement('span');
    name.className = 'act-name';
    name.textContent = act.activity + (act.direction ? ' · ' + act.direction.toUpperCase() : '');

    const tag = document.createElement('span');
    tag.className = 'act-tag';
    tag.textContent = act.tag;

    // Color by category
    const cat = SettingsService.getTagCategory(act.tag);
    const colors = {good:'var(--good)', bad:'var(--bad)', neutral:'var(--neutral)', non:'var(--warn)'};
    tag.style.borderLeftColor = colors[cat] || 'var(--brand)';

    item.appendChild(time);
    item.appendChild(name);
    item.appendChild(tag);
    list.appendChild(item);
  });

  // Activity count
  const countEl = document.createElement('div');
  countEl.className = 'act-count';
  countEl.textContent = `${dayActs.length} attività`;
  list.appendChild(countEl);
}

/* ===== Render Day Health Summary ===== */
function renderDayHealth(dateStr){
  // Remove previous health elements
  document.querySelectorAll('.health-bar, .health-summary, .health-coverage').forEach(el=> el.remove());

  const health = calcDayHealth(dateStr);
  if(!health) return;

  const container = $('#actList');

  // Coverage info
  const covEl = document.createElement('div');
  covEl.className = 'health-coverage';
  const lines = ['Copertura ' + fmtMins(health.total)];
  if (health.perTag.Sleep) lines.push('Sleep ' + fmtMins(health.perTag.Sleep) +
    (health.automaticSleep ? ' (automatico ' + fmtMins(health.automaticSleep) + ')' : ''));
  covEl.textContent = lines.join(' · ');
  container.after(covEl);

  // Stacked bar
  const bar = document.createElement('div');
  bar.className = 'health-bar';
  const segments = [
    {cat:'good', mins:health.good},
    {cat:'neutral', mins:health.neutral},
    {cat:'bad', mins:health.bad},
    {cat:'non', mins:health.non}
  ];
  segments.forEach(s=>{
    if(s.mins <= 0) return;
    const seg = document.createElement('div');
    seg.className = 'seg ' + s.cat;
    seg.style.width = ((s.mins / health.total) * 100) + '%';
    bar.appendChild(seg);
  });
  covEl.after(bar);

  // Legend with values
  const summary = document.createElement('div');
  summary.className = 'health-summary';
  const labels = {good:'Produttivo', neutral:'Neutro', bad:'Spreco', non:'Non gestibile'};
  const dotColors = {good:'var(--good)', neutral:'var(--neutral)', bad:'var(--bad)', non:'var(--warn)'};
  segments.forEach(s=>{
    if(s.mins <= 0) return;
    const item = document.createElement('span');
    item.className = 'hs-item';
    item.innerHTML = `<span class="hs-dot" style="background:${dotColors[s.cat]}"></span> ${labels[s.cat]}: ${fmtMins(s.mins)}`;
    summary.appendChild(item);
  });
  bar.after(summary);
}

/* ===== Smart Daily Recap ===== */
function fmtMins(m){ m=Math.round(m); const h=Math.floor(m/60), mm=Math.round(m%60); return h>0 ? (mm>0?`${h}h ${mm}m`:`${h}h`) : `${mm}m`; }

/**
 * Shorthand dictionary: expands abbreviated activity names to human-readable text.
 * Also recognizes common patterns to understand what the user actually did.
 */
const SHORTHAND = {
  // Movement / location
  'o h': 'uscito di casa', 'oh': 'uscito di casa', 'out home': 'uscito di casa',
  'i h': 'rientrato a casa', 'ih': 'rientrato a casa', 'in home': 'rientrato a casa',
  'i w': 'arrivato al lavoro', 'iw': 'arrivato al lavoro', 'in work': 'arrivato al lavoro',
  'o w': 'uscito dal lavoro', 'ow': 'uscito dal lavoro', 'out work': 'uscito dal lavoro',
  // Daily routine
  'wake': 'sveglia', 'wakeup': 'sveglia', 'wake up': 'sveglia',
  'bed': 'andato a dormire', 'nanna': 'andato a dormire',
  'dinner': 'cena', 'lunch': 'pranzo', 'breakfast': 'colazione',
  'bar': 'passato dal bar', 'coffee': 'caffè',
  'shower': 'doccia', 'gym': 'palestra', 'bike': 'bicicletta',
  // Generic
  'chill': 'relax',
};

/**
 * Expands a shorthand activity name. If not in dictionary, returns original.
 * Also tries to understand context from the tag.
 */
function expandActivity(name, tag){
  const key = name.toLowerCase().trim();
  if(SHORTHAND[key]) return SHORTHAND[key];
  // Return original (capitalized) if no shorthand match
  return name;
}

/**
 * Determines if an activity is a "transition" (movement, wake, etc.) vs a "doing" activity.
 * Transitions are short markers, not things you spend time on.
 */
function isTransition(name){
  const key = name.toLowerCase().trim();
  const transitions = ['o h','oh','i h','ih','i w','iw','o w','ow','wake','wakeup','wake up',
    'sleep','bed','out home','in home','in work','out work','bar'];
  return transitions.includes(key);
}

/**
 * Builds a chronological narrative of the day.
 */
function generateDayRecap(dateStr){
  const recapEl = $('#dayRecap');
  recapEl.innerHTML = '';
  recapEl.classList.add('hidden');

  const monthKey = dateStr.slice(0,7);
  const all = actCache.get(monthKey)?.items || [];
  const dayActs = all
    .filter(a=> a.timestamp.startsWith(dateStr) && !TimeData.isStart(a))
    .sort((a,b)=> a.timestamp.localeCompare(b.timestamp));

  if(!dayActs.length) return;

  const health = calcDayHealth(dateStr);
  if(!health) return;

  // === Build time blocks with enriched data ===
  const blocks = []; // {name, expanded, tag, cat, startTime, endTime, mins}
  const segments = TimeData.daySegments(all, dateStr, actCache.get(monthKey).asOf);
  for(const segment of segments){
    if (segment.automatic) continue;
    const mins = (segment.end - segment.start) / 60000;
    blocks.push({
      name: segment.activity,
      expanded: expandActivity(segment.activity, segment.tag),
      tag: segment.tag,
      cat: SettingsService.getTagCategory(segment.tag),
      startTime: new Date(segment.start).toLocaleTimeString('it-IT', {hour:'2-digit', minute:'2-digit'}),
      endTime: new Date(segment.end).toLocaleTimeString('it-IT', {hour:'2-digit', minute:'2-digit'}),
      mins
    });
  }

  if (!blocks.length) return;

  // === Merge consecutive same-activity blocks ===
  const merged = [];
  blocks.forEach(b=>{
    const last = merged[merged.length-1];
    if(last && last.name.toLowerCase().trim() === b.name.toLowerCase().trim()){
      last.endTime = b.endTime;
      last.mins += b.mins;
      last.count++;
    } else {
      merged.push({...b, count:1});
    }
  });

  // === Aggregate by activity name (for "top activities") ===
  const activityTime = new Map();
  const activityTag = new Map();
  blocks.forEach(b=>{
    const key = b.name.toLowerCase().trim();
    activityTime.set(key, (activityTime.get(key)||0) + b.mins);
    if(!activityTag.has(key)) activityTag.set(key, {tag:b.tag, cat:b.cat, expanded:b.expanded});
  });
  const ranked = Array.from(activityTime.entries()).sort((a,b)=> b[1]-a[1]);

  // === Aggregate by tag category ===
  const catLabels = {good:'produttivo', bad:'spreco', neutral:'neutro', non:'routine'};

  // === Key moments ===
  const wake = dayActs.find(row => ['wake','wakeup','wake up','sveglia'].includes(row.activity.toLowerCase().trim()));
  const firstTime = dayActs[0].timestamp.slice(11,16);
  const lastTime = dayActs[dayActs.length-1].timestamp.slice(11,16);
  const wakeExpanded = expandActivity(dayActs[0].activity, dayActs[0].tag);


  // === Verdict ===
  let emoji, title, verdictClass;
  const goodPct = Math.round((health.good / health.total) * 100);
  const badPct  = Math.round((health.bad / health.total) * 100);
  const nonPct  = Math.round((health.non / health.total) * 100);

  if(health.health === 'good'){
    if(goodPct >= 60) { emoji='🔥'; title='Giornata super produttiva'; }
    else { emoji='💪'; title='Giornata produttiva'; }
    verdictClass = 'good';
  } else if(health.health === 'bad'){
    if(badPct >= 60) { emoji='💤'; title='Giornata persa'; }
    else { emoji='😴'; title='Giornata da recuperare'; }
    verdictClass = 'bad';
  } else {
    if(nonPct >= 70) { emoji='⚙️'; title='Giornata di routine'; }
    else if(health.good > 0 && health.bad > 0) { emoji='⚖️'; title='Giornata mista'; }
    else { emoji='📋'; title='Giornata tranquilla'; }
    verdictClass = nonPct >= 70 ? 'non' : 'neutral';
  }

  // === Build chronological narrative ===
  const parts = [];

  // 1. Wake / start of day
  if(wake){
    parts.push(`Sveglia alle <span class="highlight">${wake.timestamp.slice(11,16)}</span>`);
  } else {
    parts.push(`Prima registrazione alle ${firstTime} · <span class="highlight">${escapeHtml(wakeExpanded)}</span>`);
  }

  // 2. Tell the story of what happened — group into phases (morning/afternoon/evening)
  const morning = merged.filter(b=> b.startTime < '12:00' && !isTransition(b.name));
  const afternoon = merged.filter(b=> b.startTime >= '12:00' && b.startTime < '18:00' && !isTransition(b.name));
  const evening = merged.filter(b=> b.startTime >= '18:00' && !isTransition(b.name));

  function describePhase(phaseName, phaseBlocks){
    if(phaseBlocks.length === 0) return null;
    // Find the dominant activity in this phase
    const sorted = [...phaseBlocks].sort((a,b)=> b.mins - a.mins);
    const top = sorted[0];
    const topPct = Math.round((top.mins / phaseBlocks.reduce((s,b)=>s+b.mins,0)) * 100);

    if(sorted.length === 1 || topPct >= 70){
      // One thing dominated this phase
      const catEmoji = {good:'✅', bad:'❌', neutral:'➖', non:'⚙️'}[top.cat] || '';
      return `${phaseName}: <span class="highlight">${escapeHtml(top.expanded)}</span> (${fmtMins(top.mins)}) ${catEmoji}`;
    } else {
      // Multiple activities
      const names = sorted.slice(0,2).map(b=> escapeHtml(b.expanded));
      return `${phaseName}: ${names.join(' e ')}`;
    }
  }

  const mDesc = describePhase('Mattina', morning);
  const aDesc = describePhase('Pomeriggio', afternoon);
  const eDesc = describePhase('Sera', evening);
  if(mDesc) parts.push(mDesc);
  if(aDesc) parts.push(aDesc);
  if(eDesc) parts.push(eDesc);

  // 3. Highlight the single biggest time sink if it dominates the whole day
  const topAct = ranked[0];
  const topInfo = activityTag.get(topAct[0]);
  const topPct = Math.round((topAct[1] / health.total) * 100);
  if(topPct >= 45 && !isTransition(topAct[0])){
    const catComment = topInfo.cat === 'good' ? ' — ben speso!' :
                       topInfo.cat === 'bad' ? ' — forse troppo?' : '';
    parts.push(`Tempo principale: <span class="highlight">${escapeHtml(topInfo.expanded)}</span> (~${fmtMins(topAct[1])}, ${topPct}%)${catComment}`);
  }

  // 4. Mention Entertainment/shows/series if they show up (recognize "watching" pattern)
  ranked.forEach(([name, mins])=>{
    const info = activityTag.get(name);
    if(info.cat === 'bad' && mins >= 60 && !isTransition(name)){
      const alreadyMentioned = parts.some(p=> p.toLowerCase().includes(name));
      if(!alreadyMentioned){
        parts.push(`<span class="highlight">${escapeHtml(info.expanded)}</span> per ${fmtMins(mins)} (${escapeHtml(info.tag)})`);
      }
    }
  });

  // Events entered after midnight close the previous evening too.
  const tail = segments.at(-1);
  if (tail?.closesNextDay) {
    parts.push(`Dalle ${lastTime} a mezzanotte · ${escapeHtml(tail.tag)} (${fmtMins((tail.end - tail.start) / 60000)})`);
  }

  // === Render ===
  recapEl.classList.remove('hidden');
  recapEl.innerHTML = `
    <h4 class="section-label">🧠 Riepilogo</h4>
    <div class="recap-box ${verdictClass}">
      <div class="recap-header">
        <span class="recap-emoji">${emoji}</span>
        <span class="recap-title">${title}</span>
      </div>
      <div class="recap-text">${parts.join('. ')}.</div>
      <div class="recap-meta">
        <span>⏱️ ${fmtMins(health.total)} tracciati</span>
        <span>📊 ${dayActs.length} attività</span>
        <span>🕐 ${firstTime} → ${lastTime}</span>
        ${goodPct > 0 ? `<span>✅ ${goodPct}% produttivo</span>` : ''}
        ${badPct > 0 ? `<span>❌ ${badPct}% spreco</span>` : ''}
      </div>
    </div>
  `;
}

/* ===== Note Loading & Auto-Save ===== */
let pendingNote = null;
let noteLoadVersion = 0;
let noteWrites = 0;
const noteDrafts = new Map();
const noteInFlight = new Set();
function persistNoteDrafts(uid){
  if(uid === currentUid) UserStorage.set('note_drafts', uid, Object.fromEntries(noteDrafts));
}

async function loadDayNote(dateStr){
  const uid = currentUid;
  const version = ++noteLoadVersion;
  if(noteCache.has(dateStr)){
    $('#dayNote').value = noteCache.get(dateStr) || '';
    $('#dayNote').disabled = false;
    updateCharCount();
    setSaveStatus(noteDrafts.has(dateStr) ? 'typing' : (noteCache.get(dateStr) ? 'saved' : ''));
    return;
  }
  $('#dayNote').value = '';
  $('#dayNote').disabled = true;
  setSaveStatus('');
  try {
    const doc = await noteCol(uid).doc(dateStr).get();
    if(uid !== currentUid || selectedDate !== dateStr || version !== noteLoadVersion) return;
    const content = doc.exists ? String(doc.data().content || '') : '';
    noteCache.set(dateStr, content);
    $('#dayNote').value = content;
    setSaveStatus(content ? 'saved' : '');
  } catch(error) {
    if(uid === currentUid && selectedDate === dateStr) setSaveStatus('error');
  } finally {
    if(uid === currentUid && selectedDate === dateStr && version === noteLoadVersion){
      $('#dayNote').disabled = false;
      updateCharCount();
    }
  }
}

async function saveDayNote(dateStr, content, uid){
  if (!uid || uid !== currentUid || auth.currentUser?.uid !== uid) return;
  const writeKey = uid + '/' + dateStr;
  if(noteInFlight.has(writeKey)) return;
  noteInFlight.add(writeKey);
  const visible = () => uid === currentUid && dateStr === selectedDate;
  if(visible()) setSaveStatus('saving');
  noteWrites++;
  try {
    if(content.trim() === '') await noteCol(uid).doc(dateStr).delete();
    else await noteCol(uid).doc(dateStr).set(TimeData.note({content, updatedAt:new Date().toISOString()}, dateStr));
    if(uid !== currentUid) return;
    if(noteDrafts.get(dateStr) === content) noteDrafts.delete(dateStr);
    persistNoteDrafts(uid);
    const monthKey = dateStr.slice(0,7);
    if(noteDaysCache.has(monthKey)){
      const days = noteDaysCache.get(monthKey);
      if(content.trim()) days.add(dateStr); else days.delete(dateStr);
    }
    if(visible() && $('#dayNote').value === content) setSaveStatus('saved');
    renderCalendar();
  } catch(error) {
    if(visible()) setSaveStatus('error');
    // Keep the draft under its original day so another day's edits cannot erase it.
  } finally {
    noteWrites--;
    noteInFlight.delete(writeKey);
    const newer = noteDrafts.get(dateStr);
    if(uid === currentUid && newer !== undefined && newer !== content) void saveDayNote(dateStr, newer, uid);
  }
}

function flushPendingNote(){
  if(noteTimer){ clearTimeout(noteTimer); noteTimer = null; }
  if(!pendingNote) return;
  const draft = pendingNote;
  pendingNote = null;
  noteCache.set(draft.dateStr, draft.content);
  void saveDayNote(draft.dateStr, draft.content, draft.uid);
}

function setupNoteAutoSave(){
  const ta = $('#dayNote');
  ta.oninput = () => {
    updateCharCount();
    if(!selectedDate || !currentUid) return;
    if(ta.value.length > MAX_NOTE){ setSaveStatus('error'); return; }
    if(noteTimer) clearTimeout(noteTimer);
    pendingNote = {uid:currentUid, dateStr:selectedDate, content:ta.value};
    noteDrafts.set(selectedDate, ta.value);
    persistNoteDrafts(currentUid);
    noteCache.set(selectedDate, ta.value);
    setSaveStatus('typing');
    noteTimer = setTimeout(flushPendingNote, NOTE_DEBOUNCE);
  };
}
window.addEventListener('beforeunload', event => {
  if(pendingNote || noteWrites || noteDrafts.size){ event.preventDefault(); event.returnValue = ''; }
});
document.addEventListener('visibilitychange', () => {
  if(document.visibilityState === 'hidden') flushPendingNote();
});
window.addEventListener('online', () => {
  for(const [date, content] of noteDrafts) void saveDayNote(date, content, currentUid);
});

function updateCharCount(){
  const len = $('#dayNote').value.length;
  $('#charCount').textContent = `${len} / ${MAX_NOTE}`;
}

function setSaveStatus(s){
  const el = $('#saveStatus');
  el.className = 'save-status';
  switch(s){
    case 'typing':  el.textContent = 'Digitazione...'; break;
    case 'saving':  el.textContent = 'Salvataggio...'; el.classList.add('saving'); break;
    case 'saved':   el.textContent = 'Salvato ✓'; el.classList.add('saved'); break;
    case 'error':   el.textContent = 'Errore ✗'; el.classList.add('error'); break;
    default:        el.textContent = '';
  }
}

/* ===== Month Navigation ===== */
function navMonth(offset){
  flushPendingNote();
  viewMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + offset, 1);
  selectedDate = null;
  $('#dayDetail').classList.add('hidden');
  renderCalendar();
}

/* ===== Boot ===== */
initNetworkDetection();

auth.onAuthStateChanged(async u=>{
  await window.firebaseReady;
  if(auth.currentUser?.uid !== u?.uid) return;
  if(noteTimer) clearTimeout(noteTimer);
  pendingNote = null;
  noteLoadVersion++;
  selectedDate = null;
  actCache.clear(); noteCache.clear(); noteDaysCache.clear();
  $('#dayDetail').classList.add('hidden');
  $('#calDays').replaceChildren();
  noteDrafts.clear();
  SettingsService.cleanupSettings();
  if(!u){ currentUid = null; location.href='../index.html'; return; }
  currentUid = u.uid;
  const storedDrafts = UserStorage.get('note_drafts', u.uid, {});
  for(const [date, content] of Object.entries(storedDrafts || {})) {
    if(TimeData.validDate(date) && typeof content === 'string' && content.length <= MAX_NOTE) {
      noteDrafts.set(date, content);
      noteCache.set(date, content);
    }
  }
  $('#userLabel').textContent = u.email || u.uid;

  monthPreferences=SettingsService.loadSettings(u.uid);

  const initialMonth = viewMonth = new Date();
  await renderCalendar();
  if(auth.currentUser?.uid !== u.uid) return;

  // Select today by default
  if(!selectedDate && viewMonth===initialMonth) selectDay(todayYMD());

  setupNoteAutoSave();
  for(const [date, content] of noteDrafts) void saveDayNote(date, content, u.uid);
});

$('#prevMonth').addEventListener('click', ()=> navMonth(-1));
$('#nextMonth').addEventListener('click', ()=> navMonth(1));
$('#todayBtn').addEventListener('click', ()=>{
  const targetMonth = viewMonth = new Date();
  selectedDate = todayYMD();
  renderCalendar().then(()=>{
    if(currentUid && viewMonth===targetMonth && selectedDate===todayYMD()) selectDay(selectedDate);
  });
});

initUIEnhancements({
    onRefresh: async () => {
      if(currentUid){
        // Clear caches and re-fetch
        actCache.clear();
        noteDaysCache.clear();
        noteCache.clear();
        await renderCalendar();
        if(selectedDate) await selectDay(selectedDate);
        showToast('✅ Aggiornato');
      }
    }
  });
