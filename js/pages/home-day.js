/* Each marker closes an interval, starting at local midnight. */
const HomeDay = (() => {
  const dialog = $('#editDialog');
  const list = $('#timeline');
  const chart = $('#dayChart');
  const sync = $('#daySync');
  const categories = {good:'Produttivo', neutral:'Neutro', bad:'Spreco', non:'Non gestibile'};
  let session = null;
  let editing = null;
  const notice=$('#yesterdayNotice');
  const undo=$('#yesterdayUndo');
  let dismissTimer;

  function duration(ms) {
    const minutes = Math.round(ms / 60000);
    if (ms > 0 && !minutes) return '<1m';
    if (minutes < 60) return minutes + 'm';
    return Math.floor(minutes / 60) + 'h' + (minutes % 60 ? ' ' + minutes % 60 + 'm' : '');
  }

  function element(tag, text) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    return node;
  }

  function status(state, message) {
    sync.dataset.state = state;
    sync.textContent = message;
  }

  function current(scope) {
    return scope === session && scope.uid === auth.currentUser?.uid;
  }

  function showYesterday(scope) {
    const show=scope.missed && navigator.onLine &&
      UserStorage.get('ignoredDay',scope.uid)!==scope.yesterday;
    notice.hidden=!show;
    $('#recoverDay').hidden=show;
    if(show || !scope.missed)undo.hidden=true;
    $('#recoverYesterday').disabled=$('#recoverDay').disabled;
  }
  $('#recoverYesterday').onclick=()=>{
    const scope=session;
    if(!scope || !current(scope))return;
    if(scope.day!==getLocalISODateTimeNow().slice(0,10))return refreshDay();
    $('#recoverDay').click();
  };
  $('#dismissYesterday').onclick=()=>{
    if(!session || !current(session))return;
    UserStorage.set('ignoredDay',session.uid,session.yesterday);
    showYesterday(session);
    undo.hidden=false;
    clearTimeout(dismissTimer);
    dismissTimer=setTimeout(()=>{undo.hidden=true;},5000);
  };
  $('#undoDismiss').onclick=()=>{
    if(!session || !current(session))return;
    UserStorage.set('ignoredDay',session.uid,null);
    showYesterday(session);
  };
  $('#toggleDayScope').onclick=()=>{
    if(!session || !current(session))return;
    session.reveal=!session.reveal;
    refreshCategories();
  };

  function render(scope, rows,animate=false) {
    $('#appBox').classList.remove('pending-day');
    const before=animate?HomeFeedback.capture():null;
    scope.onClock();
    const segments = TimeData.daySegments(rows, scope.day, 0);
    const sessions = new Map(TimeData.activitySessions(scope.previous?[scope.previous,...rows]:rows)
      .filter(s=>s.day===scope.day).map(s=>[s.id,s]));
    scope.sessions=sessions;
    const durations = new Map(segments.map(item => [item.id, item.end - item.start]));
    const last = rows.at(-1);
    $('#trackedTime').textContent = duration(segments.reduce((sum, item) => sum + item.end - item.start, 0));
    $('#intervalCount').textContent = segments.length === 1 ? '1 intervallo' : segments.length + ' intervalli';
    $('#dayLastTime').textContent = last ? last.timestamp.slice(11, 16) : '—';
    $('#dayLastName').textContent = last ? last.activity : 'Nessuna';
    $('#dayEmpty').textContent = rows.length ? '' : 'Quando finisci un’attività, registrala qui sopra.';
    $('#dayEmpty').hidden = !!rows.length;
    chart.replaceChildren();
    const filtered=$('#onlyColors').checked;
    const hideNon=UserStorage.get('hideUnmanaged',scope.uid,false)===true;
    if(!hideNon)scope.reveal=false;
    const limited=hideNon && !scope.reveal;
    $('#dayFacts').hidden=limited;
    let manageable=0;
    const categoryTimes=new Map();
    const categoryCounts=new Map();
    const edits=new Map();
    list.replaceChildren();
    for (const row of rows) {
      if (TimeData.isStart(row) && (limited || (row.timestamp.slice(11,16)==='00:00' && rows.length>1))) continue;
      const ms = durations.get(row.id);
      const category=SettingsService.getTagCategory(row.tag);
      if(category==='non' && limited)continue;
      if(category!=='non')manageable+=ms||0;
      if (ms) {
        categoryTimes.set(category,(categoryTimes.get(category)||0)+ms);
        categoryCounts.set(category,(categoryCounts.get(category)||0)+1);
        if (!filtered || category==='good' || category==='bad') {
          const bar = element('span');
          bar.dataset.eventId=row.id;
          bar.dataset.stamp=row.timestamp;
          bar.style.flexGrow = String(ms);
          bar.style.backgroundColor = SessionView.color(row.tag);
          bar.title = row.tag+' · '+categories[category]+' · '+duration(ms);
          chart.append(bar);
        }
      }
      const item = element('li');
      item.dataset.eventId=row.id;
      const whole = sessions.get(row.id);
      const event = element('button');
      event.type = 'button';
      event.className = 't-event';
      event.style.setProperty('--color',SessionView.color(row.tag));
      const time = element('time', row.timestamp.slice(11, 16));
      time.dateTime = row.timestamp;
      event.append(time);
      event.insertAdjacentHTML('beforeend',SessionView.token(row.tag));
      const direction = ['in', 'out'].includes(row.direction) ? ' · ' + row.direction.toUpperCase() : '';
      const description = element('span');
      description.className = 't-tagname';
      const detail = element('small',row.tag);
      const overnight = whole && whole.parts[0].day !== scope.day;
      if (overnight) detail.append(element('em',' · '+duration(whole.end-whole.start)+' totali'));
      if (TimeData.isStart(row)) detail.textContent='Si conta da qui';
      else if (!whole) detail.append(row === rows[0] ? ' · Inizio giornata' : ' · Stesso orario');
      description.append(element('b', row.activity+direction),detail);
      const elapsed = element('span',duration(ms||0)+(overnight?' oggi':''));
      elapsed.className = 't-duration';
      event.append(description,elapsed);
      if(whole) {
        event.setAttribute('aria-haspopup','dialog');
        event.onclick = () => {if(current(scope)) SessionView.showSession(whole);};
      } else event.disabled=true;
      const button = element('button');
      button.type = 'button';
      button.className = 't-square edit-record';
      button.setAttribute('aria-label', 'Modifica ' + row.activity + ' delle ' + time.textContent);
      button.innerHTML = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 16 16 4a2.83 2.83 0 0 1 4 4L8 20l-5 1zM14 6l4 4"/></svg>';
      button.addEventListener('click', () => openEdit(scope, row));
      edits.set(row.id,button);
      item.append(event, button);
      // Only the list is newest first. The chart and interval calculations stay chronological.
      list.prepend(item);
    }
    $('#dayScope').hidden=!hideNon || !rows.length;
    $('#scopeLabel').textContent='Tempo gestibile · '+duration(manageable);
    $('#toggleDayScope').textContent=limited?'Mostra tutto':'Solo gestibile';
    if(limited && rows.length && !list.childElementCount) {
      $('#dayEmpty').hidden=false;
      $('#dayEmpty').textContent='Nessuna attività gestibile registrata finora.';
    }
    $('#dayColors').hidden=!categoryTimes.size;
    for (const [category,prefix] of [['good','productive'],['bad','wasted']]) {
      $('#'+prefix+'Time').textContent=duration(categoryTimes.get(category)||0);
      $('#'+prefix+'Count').textContent=(categoryCounts.get(category)||0)+' attività';
    }
    const shown=(categoryTimes.get('good')||0)+(categoryTimes.get('bad')||0);
    $('#chartScope').hidden=!filtered;
    $('#chartScope').textContent=shown?'Verde e rosso · '+duration(shown):'Ancora nessun intervallo verde o rosso';
    const legend=$('#dayLegend');
    legend.replaceChildren();
    for (const [category,name] of Object.entries(categories)) {
      if(!categoryTimes.has(category)) continue;
      const line=element('div');
      const dot=element('i');
      dot.style.backgroundColor='var(--time-'+category+')';
      line.append(dot,element('span',name),element('strong',duration(categoryTimes.get(category))));
      legend.append(line);
    }
    HomeDial.render(scope,segments,edits,duration);
    HomeFeedback.play(before);
  }

  function hasMinute(stamp) {
    return !!(session && current(session) && session.rows?.some(row=>row.timestamp.startsWith(stamp)));
  }

  function interval(id) {
    if(!session || !current(session))return null;
    const item=session.sessions?.get(id);
    if(!item)return null;
    const from=new Date(item.start).toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit'});
    return {from,elapsed:duration(item.end-item.start)};
  }

  $('#onlyColors').onchange=()=>{
    if(!session || !current(session)) return;
    UserStorage.set('onlyColors',session.uid,$('#onlyColors').checked);
    refreshCategories();
  };

  function openEdit(scope, row) {
    if (!current(scope)) return;
    editing = {scope, row};
    $('#editActivity').disabled=$('#editTag').disabled=TimeData.isStart(row);
    $('#editActivity').value = row.activity;
    $('#editTime').value = row.timestamp.slice(11, 19);
    const tags = new Set([...SettingsService.getTagNames(), row.tag]);
    $('#editTag').replaceChildren(...Array.from(tags, tag => new Option(tag, tag)));
    $('#editTag').value = row.tag;
    $('#editHint').textContent = 'Se cambi orario, le durate degli intervalli vicini verranno ricalcolate.';
    $('#editError').textContent = '';
    $('#deleteEvent').hidden = TimeData.isStart(row);
    $('#deleteEvent').disabled = $('#saveEdit').disabled = false;
    dialog.showModal();
  }

  $('#cancelEdit').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { editing = null; });
  $('#editForm').onsubmit = async event => {
    event.preventDefault();
    await changeEvent(false);
  };
  $('#deleteEvent').onclick=()=>changeEvent(true);
  async function changeEvent(remove) {
    const draft = editing;
    if (!draft || !current(draft.scope) || $('#saveEdit').disabled) return;
    const {scope, row} = draft;
    if(remove && (TimeData.isStart(row) || !confirm('Eliminare “'+row.activity+'” delle '+row.timestamp.slice(11,16)+'? Il tempo sarà ricalcolato tra gli eventi rimasti.'))) return;
    $('#deleteEvent').disabled = $('#saveEdit').disabled = true;
    try {
      if (!navigator.onLine) throw new Error('Per modificare, torna online e riprova.');
      const update = !remove && TimeData.activity({
        activity: $('#editActivity').value, tag: $('#editTag').value,
        timestamp: scope.day + 'T' + $('#editTime').value
      });
      const ref = scope.collection.doc(row.id);
      await db.runTransaction(async transaction => {
        const latest = await transaction.get(ref);
        const saved=latest.exists && TimeData.activity(latest.data());
        if (!current(scope) || draft !== editing || !saved ||
            ['activity', 'timestamp', 'tag', 'location', 'direction'].some(key => saved[key] !== row[key])) {
          throw new Error('La registrazione è cambiata. Chiudi e riaprila dalla lista.');
        }
        if(remove) transaction.delete(ref);
        else transaction.set(ref, update, {merge:true});
      });
      if (draft !== editing || !current(scope)) return;
      dialog.close();
      showToast(remove?'Attività eliminata':'Attività aggiornata');
    } catch (error) {
      if (draft === editing) $('#editError').textContent = error.code ? 'Modifica non salvata. Controlla la connessione e riprova.' : error.message;
    } finally {
      if (draft === editing) $('#deleteEvent').disabled = $('#saveEdit').disabled = false;
    }
  };

  function stop() {
    HomeDial.reset();
    clearTimeout(dismissTimer);
    notice.hidden=undo.hidden=$('#dayScope').hidden=true;
    $('#recoverDay').hidden=false;
    if (session) {
      session.unsubscribeDay();
      session.unsubscribePrevious();
      session.unsubscribeLast();
    }
    session = null;
    editing = null;
    dialog.close();
    SessionView.reset();
    $('#editForm').reset();
    $('#editTag').replaceChildren();
    list.replaceChildren();
    chart.replaceChildren();
    $('#dayLegend').replaceChildren();
    $('#dayColors').hidden=true;
    $('#dayColors').open=false;
    $('#trackedTime').textContent = $('#dayLastTime').textContent = '—';
    $('#intervalCount').textContent = $('#dayLastName').textContent = '';
    $('#productiveTime').textContent=$('#wastedTime').textContent='—';
    $('#productiveCount').textContent=$('#wastedCount').textContent='';
    $('#appBox').classList.add('pending-day');
    $('#dayEmpty').hidden = true;
    $('#dayEmpty').textContent = '';
    status('loading', 'Aggiornamento…');
  }

  function start(uid, onLast, onClock) {
    stop();
    const day = getLocalISODateTimeNow().slice(0, 10);
    const collection = db.collection('users/' + uid + '/activities');
    const yesterday=TimeData.shiftDate(day,-1);
    const scope = session = {uid, day, yesterday, collection, onLast, onClock, previous:null, rows:null,missed:false,reveal:false};
    $('#yesterdayDate').textContent='Ieri · '+new Date(yesterday+'T12:00').toLocaleDateString('it-IT',{day:'numeric',month:'short'});
    $('#onlyColors').checked=UserStorage.get('onlyColors',uid,false)===true;
    $('#todayDate').textContent = new Date().toLocaleDateString('it-IT', {weekday:'short', day:'numeric', month:'short'});
    scope.unsubscribeLast = collection.orderBy('timestamp','desc').limit(1).onSnapshot({includeMetadataChanges:true},snapshot => {
      if (current(scope) && !(snapshot.empty && snapshot.metadata?.fromCache)) onLast(snapshot.docs[0]?.data() || null);
    }, () => {
      if (current(scope)) $('#lastRecord').textContent = 'Ultima attività non disponibile';
    });
    const tomorrow = TimeData.shiftDate(day, 1);
    // The latest earlier event also distinguishes an empty yesterday from a new account.
    // Only the adjacent date can contribute to today's first session.
    scope.unsubscribePrevious = collection.where('timestamp','<',day+'T00:00').orderBy('timestamp','desc').limit(2)
      .onSnapshot({includeMetadataChanges:true},snapshot=>{
      if(!current(scope)) return;
      const prior=snapshot.docs.flatMap(doc=>{
        try {return [{...TimeData.activity(doc.data()),id:doc.id}];}
        catch (_) {return [];}
      });
      const lastReal=prior.find(r=>!TimeData.isStart(r));
      scope.missed=!!lastReal && lastReal.timestamp.slice(0,10)<yesterday &&
        !snapshot.metadata?.fromCache && !snapshot.metadata?.hasPendingWrites && prior.length===snapshot.docs.length;
      showYesterday(scope);
      const previous=prior[0]?.timestamp.startsWith(yesterday)?prior[0]:null;
      if(previous?.timestamp===scope.previous?.timestamp && previous?.tag===scope.previous?.tag) return;
      scope.previous=previous;
      if(scope.rows) render(scope,scope.rows);
    },()=>{
      if(current(scope)) {
        scope.missed=false;
        showYesterday(scope);
        status('error','Inizio di ieri non disponibile');
      }
    });
    scope.unsubscribeDay = collection.where('timestamp','>=',day).where('timestamp','<',tomorrow)
      .orderBy('timestamp').onSnapshot({includeMetadataChanges:true}, snapshot => {
        if (!current(scope)) return;
        const initial=scope.rows===null;
        if(initial || !snapshot.docChanges || snapshot.docChanges().length) {
          scope.rows = snapshot.docs.flatMap(doc => {
            try { return [{...TimeData.activity(doc.data()), id:doc.id}]; }
            catch (_) { return []; }
          });
          render(scope,scope.rows,!initial);
          QuickHints.today(uid,day,scope.rows);
        }
        if (snapshot.metadata?.hasPendingWrites) status('waiting','Invio in attesa');
        else if (!navigator.onLine) status('offline','Offline');
        else if (snapshot.metadata?.fromCache) status('cached','Dati locali');
        else status('ready','Sincronizzato');
      }, () => {
        if (!current(scope)) return;
        QuickHints.today(uid,day,[]);
        status('error','Errore di sincronizzazione');
        $('#appBox').classList.remove('pending-day');
        if (!list.children.length) {
          $('#dayEmpty').hidden=false;
          $('#dayEmpty').textContent = 'Ricarica la pagina per riprovare.';
        }
      });
  }

  function refreshDay(force = false) {
    if (!session || !current(session)) return;
    if (force || session.day !== getLocalISODateTimeNow().slice(0, 10)) start(session.uid, session.onLast,session.onClock);
  }

  function lastWake() {
    if(!session || !current(session)) return null;
    const wake=session.rows?.findLast(row=>row.tag==='Sleep' && Date.parse(row.timestamp)<=Date.now()) ||
      (session.previous?.tag==='Sleep'?session.previous:null);
    return wake?Date.parse(wake.timestamp):null;
  }

  function refreshCategories() {
    if(!session || !current(session))return;
    showYesterday(session);
    if(session.rows)render(session,session.rows);
  }

  window.addEventListener('pageshow',()=>{refreshDay();refreshCategories();});
  window.addEventListener('storage',e=>{
    if(e.key?.endsWith(':hideUnmanaged') || e.key?.endsWith(':ignoredDay'))refreshCategories();
  });

  window.addEventListener('offline', () => {
    if(session && current(session))showYesterday(session);
    if (session && sync.dataset.state !== 'waiting') status('offline','Offline');
  });
  window.addEventListener('online', () => {
    if (session && !dialog.open) refreshDay(true);
  });
  return {start, stop, refreshDay, lastWake, refreshCategories,hasMinute,interval};
})();
