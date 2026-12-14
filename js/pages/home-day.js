/* The first marker opens the day. Each subsequent marker closes an interval. */
const HomeDay = (() => {
  const dialog = $('#editDialog');
  const list = $('#timeline');
  const chart = $('#dayChart');
  const sync = $('#daySync');
  let session = null;
  let editing = null;

  function duration(ms) {
    const minutes = Math.round(ms / 60000);
    if (ms > 0 && !minutes) return '<1m';
    if (minutes < 60) return minutes + 'm';
    return Math.floor(minutes / 60) + 'h' + (minutes % 60 ? ' ' + minutes % 60 + 'm' : '');
  }

  function color(tag) {
    const palette = ['#5186cc', '#9974cc', '#36a580', '#e4a241', '#db7880', '#789299'];
    let hash = 0;
    for (const char of String(tag)) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    return palette[hash % palette.length];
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

  function render(scope, rows) {
    const segments = TimeData.daySegments(rows, scope.day);
    const durations = new Map(segments.map(item => [item.id, item.end - item.start]));
    const last = rows.at(-1);
    $('#trackedTime').textContent = duration(segments.reduce((sum, item) => sum + item.end - item.start, 0));
    $('#intervalCount').textContent = segments.length === 1 ? '1 intervallo' : segments.length + ' intervalli';
    $('#dayLastTime').textContent = last ? last.timestamp.slice(11, 16) : '—';
    $('#dayLastName').textContent = last ? last.activity : 'Nessuna';
    $('#dayEmpty').textContent = rows.length ? '' : 'Registra la prima attività di oggi. Dalla seconda vedrai anche le durate.';
    $('#dayEmpty').hidden = !!rows.length;
    chart.replaceChildren();
    list.replaceChildren();
    for (const row of rows) {
      const ms = durations.get(row.id);
      if (ms) {
        const bar = element('span');
        bar.style.flexGrow = String(ms);
        bar.style.backgroundColor = color(row.tag);
        chart.append(bar);
      }
      const item = element('li');
      const time = element('time', row.timestamp.slice(11, 16));
      time.dateTime = row.timestamp;
      const marker = element('span');
      marker.className = 'marker';
      const dot = element('i');
      dot.style.backgroundColor = ms ? color(row.tag) : '#a2a3a6';
      marker.append(dot);
      const direction = ['in', 'out'].includes(row.direction) ? ' · ' + row.direction.toUpperCase() : '';
      const description = element('div', String(row.activity || 'Attività') + direction);
      description.className = 'record';
      const detail = ms ? duration(ms) : row === rows[0] ? 'Inizio giornata' : 'Stesso orario';
      description.append(element('small', String(row.tag || '') + ' · ' + detail));
      const button = element('button');
      button.type = 'button';
      button.setAttribute('aria-label', 'Modifica ' + row.activity + ' delle ' + time.textContent);
      button.innerHTML = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 16 16 4a2.83 2.83 0 0 1 4 4L8 20l-5 1zM14 6l4 4"/></svg>';
      button.addEventListener('click', () => openEdit(scope, row));
      item.append(time, marker, description, button);
      list.append(item);
    }
  }

  function openEdit(scope, row) {
    if (!current(scope)) return;
    editing = {scope, row};
    $('#editActivity').value = row.activity;
    $('#editTime').value = row.timestamp.slice(11, 19);
    const tags = new Set([...SettingsService.getTagNames(), row.tag]);
    $('#editTag').replaceChildren(...Array.from(tags, tag => new Option(tag, tag)));
    $('#editTag').value = row.tag;
    $('#editHint').textContent = 'Se cambi orario, le durate degli intervalli vicini verranno ricalcolate.';
    $('#editError').textContent = '';
    $('#saveEdit').disabled = false;
    dialog.showModal();
  }

  $('#cancelEdit').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { editing = null; });
  $('#editForm').onsubmit = async event => {
    event.preventDefault();
    const draft = editing;
    if (!draft || !current(draft.scope) || $('#saveEdit').disabled) return;
    const {scope, row} = draft;
    $('#saveEdit').disabled = true;
    try {
      if (!navigator.onLine) throw new Error('Per modificare, torna online e riprova.');
      const update = TimeData.activity({
        activity: $('#editActivity').value, tag: $('#editTag').value,
        timestamp: scope.day + 'T' + $('#editTime').value
      });
      const ref = scope.collection.doc(row.id);
      await db.runTransaction(async transaction => {
        const latest = await transaction.get(ref);
        if (!current(scope) || draft !== editing || !latest.exists ||
            ['activity', 'timestamp', 'tag'].some(key => latest.data()[key] !== row[key])) {
          throw new Error('La registrazione è cambiata. Chiudi e riaprila dalla lista.');
        }
        transaction.set(ref, update, {merge:true});
      });
      if (draft !== editing || !current(scope)) return;
      dialog.close();
      showToast('Attività aggiornata');
    } catch (error) {
      if (draft === editing) $('#editError').textContent = error.code ? 'Modifica non salvata. Controlla la connessione e riprova.' : error.message;
    } finally {
      if (draft === editing) $('#saveEdit').disabled = false;
    }
  };

  function stop() {
    if (session) {
      session.unsubscribeDay();
      session.unsubscribeLast();
    }
    session = null;
    editing = null;
    dialog.close();
    $('#editForm').reset();
    $('#editTag').replaceChildren();
    list.replaceChildren();
    chart.replaceChildren();
    $('#trackedTime').textContent = $('#dayLastTime').textContent = '—';
    $('#intervalCount').textContent = $('#dayLastName').textContent = '';
    $('#dayEmpty').hidden = false;
    $('#dayEmpty').textContent = 'Caricamento…';
    status('loading', 'Aggiornamento…');
  }

  function start(uid, onLast) {
    stop();
    const day = getLocalISODateTimeNow().slice(0, 10);
    const collection = db.collection('users/' + uid + '/activities');
    const scope = session = {uid, day, collection, onLast};
    $('#todayDate').textContent = new Date().toLocaleDateString('it-IT', {weekday:'short', day:'numeric', month:'short'});
    scope.unsubscribeLast = collection.orderBy('timestamp','desc').limit(1).onSnapshot(snapshot => {
      if (current(scope) && !(snapshot.empty && snapshot.metadata?.fromCache)) onLast(snapshot.docs[0]?.data() || null);
    }, () => {
      if (current(scope)) $('#lastRecord').textContent = 'Ultima attività non disponibile';
    });
    const tomorrow = new Date(day + 'T00:00:00Z');
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    scope.unsubscribeDay = collection.where('timestamp','>=',day).where('timestamp','<',tomorrow.toISOString().slice(0,10))
      .orderBy('timestamp').onSnapshot({includeMetadataChanges:true}, snapshot => {
        if (!current(scope)) return;
        const rows = snapshot.docs.map(doc => ({...doc.data(), id:doc.id}))
          .filter(row => TimeData.validTimestamp(row.timestamp));
        render(scope, rows);
        if (snapshot.metadata?.hasPendingWrites) status('waiting','Invio in attesa');
        else if (!navigator.onLine) status('offline','Offline');
        else if (snapshot.metadata?.fromCache) status('cached','Dati locali');
        else status('ready','Sincronizzato');
      }, () => {
        if (!current(scope)) return;
        status('error','Errore di sincronizzazione');
        if (!list.children.length) $('#dayEmpty').textContent = 'Ricarica la pagina per riprovare.';
      });
  }

  function refreshDay(force = false) {
    if (!session || !current(session)) return;
    if (force || session.day !== getLocalISODateTimeNow().slice(0, 10)) start(session.uid, session.onLast);
  }

  window.addEventListener('offline', () => {
    if (session && sync.dataset.state !== 'waiting') status('offline','Offline');
  });
  window.addEventListener('online', () => {
    if (session && !dialog.open) refreshDay(true);
  });
  return {start, stop, refreshDay};
})();
