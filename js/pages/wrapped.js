/* Wrapped reads the signed-in user's activity window on demand. No reports
   are uploaded. An archive entry always reflects the latest corrections. */
const WrappedView = (() => {
  'use strict';
  const entry=$('#wrappedEntry'), invite=$('#wrappedOpen'), archive=$('#wrappedArchive');
  const dialog=$('#wrappedDialog'), body=$('#wrappedBody'), next=$('#wrappedNext');
  const back=$('#wrappedBack'), close=$('#wrappedClose'), library=$('#wrappedLibrary');
  const focusButton=$('#wrappedFocus');
  const escape=escapeHtml;
  const date=d=>new Date(d+'T12:00');
  const day=d=>date(d).getDate();
  const monthLabel=m=>date(m+'-01').toLocaleDateString('it-IT',{month:'long',year:'numeric'});
  const stamp=d=>date(d).toLocaleDateString('it-IT',{day:'numeric',month:'short'});
  const two=n=>String(n).padStart(2,'0');
  const clock=m=>two(Math.floor(Math.round(m)/60))+':'+two(Math.round(m)%60);
  const unit=(n,one,many)=>n+' '+(n===1?one:many);
  const days=n=>unit(n,'giorno','giorni');
  const short=s=>escape(s.length>55?s.slice(0,54)+'…':s);
  const monthKey=d=>d.slice(0,7);
  const currentMonth=()=>monthKey(todayYMD());
  const validMonth=m=>typeof m==='string' && TimeData.validDate(m+'-01') && m<=currentMonth();
  const opened=()=>UserStorage.get('wrappedSeen',uid,[]);
  let uid=null, request=0, recent=[], olderThan=null, historyReady=false;
  let report=null, page=0, choice=0, goal=null, panel='', thumb='';

  function active() {
    return !!uid && auth.currentUser?.uid===uid;
  }
  function valid(ticket) {
    return active() && ticket===request && dialog.open;
  }
  const seenKey=month=>month===currentMonth()?'preview:'+month:month;
  function viewed(month) {
    const list=opened();
    return Array.isArray(list) && list.includes(seenKey(month));
  }
  function remember(month) {
    if (viewed(month)) return;
    const list=opened();
    const previous=Array.isArray(list)?list.filter(m=>validMonth(m)||m===seenKey(currentMonth())):[];
    UserStorage.set('wrappedSeen',uid,[seenKey(month),...previous.slice(0,119)]);
  }
  function readGoal() {
    const saved=UserStorage.get('wrappedGoal',uid);
    if (saved && TimeData.validDate(saved.start) && saved.start<=todayYMD() &&
        ['activity','tag'].includes(saved.type) && typeof saved.name==='string' &&
        saved.name.length>0 && saved.name.length<=500) return saved;
    return null;
  }
  function paintEntry() {
    if (!active()) return;
    entry.hidden=false;
    const month=recent.find(m=>m!==currentMonth()) || recent[0];
    const show=!!month && !viewed(month);
    entry.classList.toggle('w-feature',show);
    invite.hidden=!show;
    invite.querySelector('small').textContent=show?
      (month===currentMonth()?'In corso · ':'Rivivi ')+monthLabel(month):'';
    invite.dataset.month=month||'';
    archive.querySelector('span').textContent=show?'Archivio':'Archivio Wrapped';
    focusButton.hidden=!goal;
    focusButton.textContent=goal && TimeData.shiftDate(goal.start,6)<todayYMD()?'Esito dei 7 giorni':'Focus 7 giorni';
    if (show && !thumb) {
      thumb=orbit(true);
      invite.querySelector('.w-thumb').innerHTML=thumb;
    }
  }
  // Reuse the same recent page as the tag picker. Discover older months lazily.
  function discover(snapshot) {
    if (!active() || panel==='archive') return;
    const found=new Set();
    for (const doc of snapshot.docs) {
      try {
        const ts=TimeData.activity(doc.data()).timestamp;
        if (TimeData.isStart({...doc.data(),id:doc.id})) continue;
        if (Date.parse(ts)<=Date.now()) found.add(monthKey(ts));
      } catch { /* Skip malformed legacy events. */ }
    }
    recent=[...found].sort().reverse();
    historyReady=!snapshot.metadata?.fromCache;
    olderThan=historyReady && snapshot.docs.length>=500 ? recent.at(-1) : null;
    paintEntry();
  }
  function reset() {
    dismiss();
    uid=null; recent=[]; olderThan=null; historyReady=false; goal=null; entry.hidden=true;
    invite.hidden=true; invite.dataset.month='';
    invite.querySelector('small').textContent='';
    focusButton.hidden=true;
  }
  function start(account) {
    if (!account || auth.currentUser?.uid!==account) return;
    uid=account;
    goal=readGoal();
    paintEntry();
    route();
  }
  function route() {
    if (!active()) return;
    const match=location.hash.match(/^#wrapped(?:\/(\d{4}-\d{2}))?$/);
    if (match) {
      history.replaceState(null,'',location.pathname+location.search+'#sessioni');
      if (validMonth(match[1])) showMonth(match[1]);
      else showArchive();
    }
  }
  function dismiss() {
    request++;
    panel='';report=null;page=0;choice=0;
    dialog.close();
    body.replaceChildren();
    $('#wrappedMonth').textContent='';
    if (active() && invite.hidden && document.activeElement===document.body) archive.focus({preventScroll:true});
  }
  function show(view,month='') {
    panel=view;
    report=null;
    dialog.dataset.page='';
    library.hidden=view==='archive';
    dialog.querySelector('.w-progress').hidden=dialog.querySelector('.w-bottom').hidden=true;
    $('#wrappedMonth').textContent=month;
    body.innerHTML='<span class="time-busy" role="status" aria-label="Caricamento riepilogo"></span>';
    if (!dialog.open) dialog.showModal();
    close.focus({preventScroll:true});
    dialog.scrollTop=0;
    return ++request;
  }
  function errorState() {
    body.innerHTML='<p>Riepilogo non disponibile. Controlla la connessione e riprova.</p>'+
      '<button class="w-action" data-library>Archivio Wrapped</button>';
  }
  function monthButton(m) {
    const status=m===currentMonth()?'In corso':viewed(m)?'Rivedi':'Apri';
    return '<button class="w-row" data-month="'+m+'"><span>'+monthLabel(m)+'</span><small>'+status+' ›</small></button>';
  }
  function showArchive() {
    if (!active()) return;
    const ticket=show('archive');
    body.innerHTML='<div class="w-kicker">I tuoi mesi</div><h3>Archivio Wrapped</h3>'+
      '<p class="w-note">Ricalcolato sul dispositivo dalle tue attività. I mesi senza eventi non compaiono.</p>'+
      '<div class="w-list">'+recent.map(monthButton).join('')+'</div><div class="w-more"></div>';
    if (olderThan || !historyReady) loadOlder(ticket);
    else if (!recent.length) emptyArchive(body.querySelector('.w-more'));
  }
  function emptyArchive(more) {
    more.innerHTML='<p>Il tuo primo Wrapped inizia con un evento. Torna qui dopo aver registrato un’attività.</p><a href="../index.html">Vai a Oggi →</a>';
  }
  async function loadOlder(ticket) {
    const more=body.querySelector('.w-more');
    more.textContent='Cerco i mesi precedenti…';
    const list=body.querySelector('.w-list');
    try {
      // One document per additional month, skipping even long gaps without
      // fetching the complete history or maintaining a second index of events.
      for (let i=0;i<12 && valid(ticket);i++) {
        const until=olderThan?olderThan+'-01':TimeData.shiftDate(todayYMD(),1);
        const snap=await col(uid).where('timestamp','>=','1970-01-01T00:00')
          .where('timestamp','<',until+'T00:00').orderBy('timestamp','desc').limit(1).get({source:'server'});
        if (!valid(ticket)) return;
        historyReady=true;
        if (snap.empty) {olderThan=null;break;}
        const doc=snap.docs[0];
        const m=String(doc.data().timestamp).slice(0,7);
        if (!validMonth(m) || (olderThan && m>=olderThan)) throw Error('Data non valida');
        olderThan=m;
        if (TimeData.isStart({...doc.data(),id:doc.id})) continue;
        if (!recent.includes(m)) {
          recent.push(m);
          recent.sort().reverse();
          list.innerHTML=recent.map(monthButton).join('');
          paintEntry();
        }
      }
      if (!valid(ticket)) return;
      more.innerHTML=olderThan?'<button class="w-action" data-older>Altri mesi</button>':'';
      if (!recent.length) emptyArchive(more);
    } catch {
      if (valid(ticket)) more.innerHTML='<p>Alcuni mesi potrebbero mancare.</p><button class="w-action" data-older>Riprova online</button>';
    }
  }

  async function read(start,end,ticket) {
    const windowData=await loadActivityWindow(col(uid),start,TimeData.shiftDate(end,1),true);
    if (!valid(ticket)) return null;
    if (!windowData.asOf) throw Error('Cache incompleta');
    return TimeWrapped.summarize(windowData.items,start,end,windowData.asOf);
  }
  async function showMonth(month) {
    if (!active() || !validMonth(month)) return;
    const {start,end}=TimeWrapped.monthRange(month,todayYMD());
    const ticket=show('month',monthLabel(month));
    try {
      const result=await read(start,end,ticket);
      if (!valid(ticket) || !result) return;
      if (!result.events) {
        body.innerHTML='<h3>Nessuna registrazione</h3><p>Non ci sono eventi validi per questo mese.</p><button class="w-action" data-library>Vedi altri mesi</button>';
        return;
      }
      report=result;
      page=0;choice=0;
      renderPage();
      remember(month);
      paintEntry();
    } catch {
      if (valid(ticket)) errorState();
    }
  }

  // The cover and the small invitation share the same procedurally drawn ribbons.
  function orbit(tiny) {
    const n=tiny?18:48, points=tiny?54:126;
    const id=tiny?'w-mini':'w-full';
    let svg='<svg aria-hidden="true" viewBox="'+(tiny?'-130 -130 260 260':'-164 -127 328 254')+'" fill="none">'+
      '<defs><linearGradient id="'+id+'" x1="0" y1=".25" x2="1" y2=".76"><stop stop-color="#f59236"/><stop offset=".24" stop-color="#ffe780"/><stop offset=".52" stop-color="#ff973e"/><stop offset=".76" stop-color="#ffde7a"/><stop offset="1" stop-color="#ffa637"/></linearGradient></defs>';
    for (let i=0;i<n;i++) {
      let path='';
      const t=i/(n-1);
      for (let j=0;j<points;j++) {
        const angle=2*Math.PI*j/points;
        const wave=11*Math.sin(3*angle+4*t)+5*Math.sin(5*angle+2.6*t)+7*Math.cos(2*angle-4.8*t);
        const r=(tiny?35:76)+(tiny?77:34)*t+wave*(.26+.93*t);
        path+=(j?'L':'M')+(r*Math.cos(angle)*(1.12+.15*t)).toFixed(1)+' '+(r*Math.sin(angle)*(.97-.055*t)).toFixed(1);
      }
      svg+='<path d="'+path+'Z" stroke="url(#'+id+')" stroke-width="'+(tiny?2.3:.88)+'" opacity="'+(.43+.48*t)+'"/>';
    }
    return svg+'</svg>';
  }
  function cover(r) {
    const c=r.change;
    const full=c && c.run===c.active && c.active===day(r.end)-day(c.start)+1;
    const n=full?c.run:r.active;
    const label=full?'giorni di fila':n===1?'giorno attivo':'giorni attivi';
    const range=monthKey(r.start)===currentMonth()?'Mese in corso':days(r.active)+' su '+r.days.length;
    const heading=full?'Ogni giorno, <em>'+short(c.name)+'.</em>':'Il tuo mese in <em>'+unit(r.events,'evento','eventi')+'.</em>';
    const description=full?'Dal '+stamp(c.start)+' hai registrato '+short(c.name)+' ogni giorno. In tutto, <b>'+fmtHM(c.minutes)+'</b>.':
      r.streak>1?'La tua serie più lunga è stata di <b>'+days(r.streak)+' consecutivi</b>.':'Ogni evento chiude l’intervallo precedente. Per misurare una durata servono due eventi.';
    return '<div class="w-cover"><div class="w-kicker">'+(full?day(c.start)+' – '+stamp(r.end):range)+'</div>'+
      '<div class="w-orbit">'+orbit(false)+'<div><strong>'+n+'</strong><span>'+label+'</span></div></div>'+
      '<h3>'+heading+'</h3><p>'+description+'</p></div>';
  }
  const bar=(label,minutes,max)=>'<div class="w-period"><span>'+label+'</span><span class="w-track"><i style="width:'+100*minutes/max+'%"></i></span><b>'+fmtHM(minutes)+'</b></div>';
  function comparison(r) {
    const c=r.change, drop=c?.comparison;
    if (c && drop) {
      const max=Math.max(drop.from,drop.to,c.to);
      const pair=row=>'<div class="w-pair"><b>'+short(row.name)+'</b>'+
        bar('1–'+(day(c.start)-1),row.from,max)+bar(day(c.start)+'–'+day(r.end),row.to,max)+'</div>';
      return '<div class="w-kicker">Cambio di abitudini</div><h3>Come è cambiato <em>il tuo tempo?</em></h3>'+
        '<p>Dal '+stamp(c.start)+' hai registrato <b>'+fmtHM(drop.from-drop.to)+' in meno al giorno</b> per '+short(drop.name)+'.</p>'+
        pair(drop)+pair(c)+'<p class="w-note">Medie giornaliere nei due periodi. Le sessioni sono divise a mezzanotte.</p>';
    }
    const leaders=r.tags.filter(t=>t.minutes>0).slice(0,4);
    const list=leaders.map(t=>'<div class="w-rank"><span>'+short(t.name)+'</span><b>'+fmtHM(t.minutes)+'</b>'+
      '<div class="w-track"><i style="width:'+100*t.minutes/leaders[0].minutes+'%"></i></div></div>').join('');
    return '<div class="w-kicker">Le tue attività</div><h3>Dove è andato <em>il tuo tempo?</em></h3>'+
      (list || '<p>Non ci sono ancora intervalli tra due eventi. Quando finisci la prossima attività, registrala per vedere le prime durate.</p>')+
      '<p class="w-note">Solo intervalli tra registrazioni, divisi a mezzanotte. Sono esclusi Sleep automatico e giorni senza eventi.</p>';
  }
  function sleepPage({type,left,right}) {
    const gym=type==='gym';
    const diff=Math.round(left.clock-right.clock), delta=Math.round(left.minutes-right.minutes);
    const title=diff?'Ti svegliavi <em>'+fmtHM(Math.abs(diff))+(diff>0?' dopo.':' prima.')+'</em>':'Stessa ora di <em>risveglio.</em>';
    const context=gym?'Nei feriali con attività fisica':'Nei feriali rispetto al weekend';
    const text=delta?fmtHM(Math.abs(delta))+' di sonno in '+(delta>0?'più':'meno'):'la stessa durata di sonno';
    function dial(row) {
      const angle=(row.clock/2)%360;
      return '<div class="w-dial"><span>'+row.label+'</span><div class="w-clock"><svg viewBox="0 0 100 100" aria-hidden="true">'+
        '<circle cx="50" cy="50" r="44" stroke="#d3bbff3a" stroke-width="2" fill="none"/>'+
        '<circle cx="50" cy="50" r="38" pathLength="60" stroke="#d3bbff" stroke-width="4" stroke-dasharray=".22 .78" fill="none"/>'+
        '<circle cx="50" cy="50" r="44" pathLength="360" stroke="#d2baff" stroke-width="3" stroke-dasharray="'+angle+' 360" transform="rotate(-90 50 50)" fill="none"/>'+
        '<circle cx="50" cy="6" r="4" fill="#e1d2ff" transform="rotate('+angle+' 50 50)"/></svg><b>'+clock(row.clock)+'</b></div>'+
        '<strong>'+fmtHM(row.minutes)+'</strong><span>di sonno · '+days(row.n)+'</span></div>';
    }
    return '<div class="w-kicker">'+(gym?'Movimento e riposo':'Sonno e weekend')+'</div><h3>'+title+'</h3>'+
      '<p>'+context+' hai registrato <b>'+text+'</b>.</p><div class="w-watch">'+dial(left)+dial(right)+'</div>'+
      '<p class="w-note">Mediane su '+days(left.n+right.n)+'. Il sonno è stimato dall’evento precedente al primo risveglio prima delle 14, esclusi i pisolini identificabili.</p>';
  }
  function rhythm(r) {
    if (r.sleep) return sleepPage(r.sleep);
    const peak=Math.max(...r.days.map(d=>d.count));
    const best=r.days.find(d=>d.count===peak);
    return '<div class="w-kicker">La tua costanza</div><h3>'+days(r.active)+' con <em>registrazioni.</em></h3>'+
      '<p>Il '+stamp(best.date)+' hai segnato <b>'+unit(peak,'evento','eventi')+'</b>.</p>'+
      '<div class="w-chart" aria-hidden="true">'+r.days.map(d=>'<i style="height:'+100*d.count/peak+'%"></i>').join('')+'</div>'+
      '<div class="w-axis"><span>'+stamp(r.start)+'</span><span>'+stamp(r.end)+'</span></div>'+
      '<p class="w-note">Eventi al giorno · '+r.events+' in tutto. I giorni vuoti non indicano come hai trascorso il tempo.</p>';
  }
  function questions(r) {
    return '<div class="w-kicker">Il prossimo passo</div><h3>Cosa vuoi seguire <em>per 7 giorni?</em></h3>'+
      '<p>Scegli una sola voce. Continua a registrare come sempre, poi torna in Statistiche per vedere il totale.</p>'+
      '<div class="w-choices">'+r.questions.map((q,i)=>'<button data-choice="'+i+'" aria-pressed="'+(choice===i)+'"><span>'+
        short(q.name)+'<small>'+(q.type==='activity'?'Attività':'Tag')+' · Tempo e giorni attivi</small></span><i></i></button>').join('')+'</div>'+
      '<p class="w-note">Facoltativo · '+(UserStorage.trusted()?'Il focus resta sul dispositivo fino al logout.':'Il focus si cancella quando chiudi la scheda o esci dall’account.')+
      (goal?' Sostituirà il focus attuale.':'')+'</p>';
  }
  function renderPage() {
    const views=[cover,comparison,rhythm,questions];
    dialog.dataset.page=page;
    dialog.querySelector('.w-progress').hidden=dialog.querySelector('.w-bottom').hidden=false;
    dialog.querySelectorAll('.w-progress i').forEach((el,i)=>el.classList.toggle('w-done',i<=page));
    body.innerHTML=views[page](report);
    $('#wrappedStep').textContent=(page+1)+' / 4';
    back.hidden=page===0;
    next.textContent=['Scopri il mese →',report.sleep?'Il tuo sonno →':'Il tuo ritmo →','Il prossimo passo →','Segui per 7 giorni'][page];
    dialog.scrollTop=0;
  }
  function move(step) {
    if (!active() || !report || panel!=='month' || page+step<0 || page+step>3) return;
    page+=step;
    renderPage();
  }
  async function showFocus() {
    if (!active() || !goal) return;
    const ticket=show('focus'), start=goal.start, end=TimeData.shiftDate(start,6);
    try {
      const r=await read(start,end>todayYMD()?todayYMD():end,ticket);
      if (!valid(ticket) || !r) return;
      const result=TimeWrapped.focus(r,goal);
      body.innerHTML='<div class="w-kicker">Focus · '+stamp(start)+' – '+stamp(end)+'</div><h3>'+short(goal.name)+'</h3>'+
        '<p><b>'+fmtHM(result.minutes)+'</b> su '+days(result.days)+' con intervalli registrati.</p>'+
        '<p class="w-note">'+(end<todayYMD()?'Settimana conclusa.':'Il conteggio parte dal primo giorno, incluso il tempo già registrato.')+' Sono esclusi gli intervalli senza due eventi.</p>'+
        '<button class="w-action" data-end>Concludi il focus</button>';
    } catch { if (valid(ticket)) errorState(); }
  }
  next.onclick=()=>{
    if (!active() || !report) return;
    if (page<3) return move(1);
    goal={...report.questions[choice],start:todayYMD()};
    UserStorage.set('wrappedGoal',uid,goal);
    paintEntry();
    showFocus();
  };
  back.onclick=()=>move(-1);
  archive.onclick=library.onclick=showArchive;
  focusButton.onclick=showFocus;
  invite.onclick=()=>showMonth(invite.dataset.month);
  close.onclick=dismiss;
  dialog.addEventListener('cancel',e=>{ e.preventDefault(); dismiss(); });
  body.addEventListener('click',e=>{
    const button=e.target.closest('button');
    if (!button || !active()) return;
    if (button.hasAttribute('data-library')) return showArchive();
    if (button.hasAttribute('data-older')) return loadOlder(request);
    if (button.dataset.month) return showMonth(button.dataset.month);
    if (button.hasAttribute('data-end')) {
      UserStorage.set('wrappedGoal',uid,null);
      goal=null;
      paintEntry();
      return dismiss();
    }
    if (button.hasAttribute('data-choice')) {
      choice=Number(button.dataset.choice);
      body.querySelectorAll('[data-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
    }
  });
  dialog.addEventListener('keydown',e=>{
    if (e.key==='ArrowRight') move(1);
    if (e.key==='ArrowLeft') move(-1);
  });
  let startTouch=null;
  dialog.addEventListener('touchstart',e=>{
    e.stopPropagation();
    startTouch=e.touches.length===1?e.touches[0]:null;
  },{passive:true});
  dialog.addEventListener('touchcancel',()=>{startTouch=null;},{passive:true});
  dialog.addEventListener('touchend',e=>{
    if (!startTouch) return;
    const dx=e.changedTouches[0].clientX-startTouch.clientX, dy=e.changedTouches[0].clientY-startTouch.clientY;
    startTouch=null;
    if (Math.abs(dx)>50 && Math.abs(dx)>1.5*Math.abs(dy)) move(dx<0?1:-1);
  },{passive:true});
  window.addEventListener('hashchange',route);
  return {start,reset,discover};
})();
