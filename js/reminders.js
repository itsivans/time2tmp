// Opt-in reminders. Preferences, delivery history and action tickets are local
// to this account and device. An actual OUT is only created on an explicit tap.
(()=>{
  'use strict';
  const R=TimeReminders, $=s=>document.querySelector(s);
  const section=$('#notifiche'), options=$('#nrOptions'), fold=$('#nrFold');
  const scope=new URL('../',document.currentScript.src);
  const card=document.createElement('aside');
  card.id='timeReminder';card.hidden=true;card.setAttribute('aria-live','polite');
  document.body.append(card);
  let session=null, registration=null;
  const active=s=>!!s && s===session && auth.currentUser?.uid===s.uid;
  const read=(s,k,fallback)=>UserStorage.get('reminder_'+k,s.uid,fallback);
  const write=(s,k,v)=>{if(active(s)) UserStorage.set('reminder_'+k,s.uid,v);};
  const prefs=s=>R.preferences(read(s,'options'));
  const history=s=>read(s,'history',null)||{};
  const collection=s=>db.collection('users/'+s.uid+'/activities');
  const supported=()=>!!window.Notification && !!navigator.serviceWorker && window.isSecureContext;
  const permission=()=>supported()?Notification.permission:'unsupported';
  const today=()=>R.ymd(new Date());
  const previousMonth=()=>TimeData.shiftDate(today().slice(0,7)+'-01',-1).slice(0,7);
  const navigate=path=>location.assign(new URL(path,scope).href);
  function worker(){
    if(!supported()) return Promise.resolve(null);
    if(!registration) registration=navigator.serviceWorker.register(new URL('service-worker.js',scope))
      .then(()=>Promise.race([navigator.serviceWorker.ready,new Promise(resolve=>setTimeout(()=>resolve(null),5000))]))
      .catch(()=>null).then(reg=>{if(!reg)registration=null;return reg;});
    return registration;
  }
  async function closeAlerts(){
    if(!navigator.serviceWorker) return;
    try {
      const reg=await navigator.serviceWorker.getRegistration(scope.href);
      if(reg?.getNotifications) for(const n of await reg.getNotifications()) if(n.data?.timeReminder) n.close();
    } catch { /* The browser may not expose previously posted notifications. */ }
  }
  function showSettings(s) {
    if(!section || !active(s)) return;
    const p=prefs(s);
    for(const input of section.querySelectorAll('[data-reminder]')) input.checked=p[input.dataset.reminder];
    const granted=permission()==='granted';
    $('#nrSummary').textContent=p.enabled?(granted?'Tempus aperta · Max 2 al giorno':'Solo nell’app · Max 2 al giorno'):'Disattivate';
    const ios=/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
    const advice=ios && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches?
      ' Su iPhone aggiungi Tempus alla schermata Home e aprila da lì per gli avvisi di sistema.':
      permission()==='denied'?' Per gli avvisi di sistema consenti le notifiche nelle impostazioni del browser.':'';
    $('#nrInfo').textContent='Gli avvisi locali funzionano mentre Tempus è aperta e attiva. A schermo bloccato o ad app chiusa non sono garantiti.'+advice+
      (UserStorage.trusted()?' Preferenze su questo dispositivo fino al logout.':' Preferenze valide per questa sessione.');
    $('#nrEvening').textContent='30 min prima delle '+(SettingsService.getBedtime().value||'23:00');
    $('#nrWork').textContent=R.workPairs(SettingsService.templatePairs()).length?
      'Se manca OUT · Alle 17:30 finché non ci sono 3 uscite':'Abbina IN e OUT con il tag Work in Pulsanti rapidi';
  }
  function expand(value) {
    if(!section) return;
    fold.setAttribute('aria-expanded',String(value));options.hidden=!value;
  }
  function status(text) { if(section) $('#nrStatus').textContent=text; }
  function sample(kind) {
    return {kind,key:'sample',entry:today()+(kind==='work'?'T08:30':'T21:15'),place:'Ufficio',
      month:previousMonth(),until:Date.now()+20*60000,test:true};
  }
  const getTicket=(s,id)=>{
    if(!active(s)) return;
    const t=read(s,'ticket');
    if(t?.id===id && t.job?.until>Date.now() && (t.job.test || prefs(s).enabled && prefs(s)[t.job.kind])) return t;
  };
  function hide(s){
    if(!active(s))return;
    card.hidden=true;card.replaceChildren();
    write(s,'ticket',null);
  }
  function content(ticket,discreet) {
    const j=ticket.job;
    const m=R.message(j,discreet);
    const delay=j.kind==='month'?new Date().setHours(18,0,0,0):Date.now()+900000;
    const actions=[{action:'primary',title:m.action}];
    if(delay>Date.now() && delay<j.until && !ticket.last) actions.push({action:'delay',title:j.kind==='month'?'Stasera':'Tra 15 min'});
    actions.push({action:'skip',title:j.kind==='month'?'Chiudi':'Oggi no'});
    return {title:(j.test?'Prova · ':'')+m.title,body:m.body,actions};
  }
  function inline(s,ticket,reveal=false) {
    if(!active(s))return;
    const {title,body,actions}=content(ticket,!reveal && prefs(s).private);
    card.innerHTML='<div class="nr-title">◷ time<button type="button" aria-label="Chiudi">×</button></div><strong></strong><p></p><nav aria-label="Azioni promemoria"></nav>';
    card.querySelector('strong').textContent=title;
    card.querySelector('p').textContent=body;
    card.querySelector('.nr-title button').onclick=()=>hide(s);
    for(const {action,title} of actions) {
      const b=document.createElement('button');b.type='button';b.textContent=title;
      b.onclick=()=>handle(s,ticket.id,action,reveal);
      card.querySelector('nav').append(b);
    }
    card.hidden=false;
  }
  async function deliver(s,job,last=false) {
    const ticket={id:crypto.randomUUID(),job,last};
    if(!active(s))return;
    card.hidden=true;
    write(s,'ticket',ticket);
    if(permission()==='granted'){
      const reg=await worker();
      if(!getTicket(s,ticket.id)) return;
      if(reg?.showNotification) {
        const message=content(ticket,prefs(s).private);
        const opts={body:message.body,icon:new URL('assets/icons/icon-192.png?v=1215',scope).href,
          data:{timeReminder:ticket.id},tag:'time-reminder',actions:message.actions.slice(0,Notification.maxActions||0)};
        try {
          await reg.showNotification(message.title,opts);
          if(job.test) status('Prova inviata. Non registra attività e non conta nel limite giornaliero.');
          return;
        } catch { /* If system delivery is unavailable, show the same card inside Tempus. */ }
      }
    }
    if(job.test) status('Prova nell’app. Nessuna attività verrà salvata.');
    inline(s,ticket);
  }
  function jobs(s) {
    const month=previousMonth();
    const seen=UserStorage.get('wrappedSeen',s.uid,[]);
    return R.plan({items:s.items,pairs:R.workPairs(SettingsService.templatePairs()),
      bedtime:SettingsService.getBedtime().value,monthWithEvents:seen?.includes?.(month)?null:s.month});
  }
  async function tick(s) {
    if(!active(s) || !prefs(s).enabled || !s.loaded || !SettingsService.getCachedSettings()) return;
    if(s.day!==today()) {restart(s);return;}
    const ticket=read(s,'ticket');
    if(ticket && (!getTicket(s,ticket.id) || !ticket.job.test && !jobs(s).some(j=>j.key===ticket.job.key && j.entry===ticket.job.entry))) {
      hide(s);void closeAlerts();
    }
    if(document.querySelector('dialog[open]') || (document.hidden && permission()!=='granted')) return;
    const run=async()=>{
      if(!active(s) || !s.loaded) return;
      const h=history(s);
      if(Date.now()-(h.last||0)<10*60000)return;
      const job=R.due(jobs(s),prefs(s),h)[0];
      if(!job)return;
      const count=h.day===today()?h.count+1:1;
      const sent=Object.fromEntries(Object.entries(h.sent||{}).filter(([k])=>k.startsWith('month-')?
        k==='month-'+previousMonth():k.slice(-10)>=today()));
      sent[job.key]=true;
      write(s,'history',{day:today(),count,last:Date.now(),sent});
      await deliver(s,job,count>=2);
    };
    if(navigator.locks) await navigator.locks.request('time-reminder-delivery',run);
    else await run();
  }
  function stop(s) {
    if(!s)return;
    s.unsubscribe?.();s.unsubscribe=null;
    clearInterval(s.timer);s.loaded=false;s.items=[];s.version++;
  }
  function unpack(snap) {
    const items=[];
    for(const doc of snap.docs) {
      try {items.push({...TimeData.activity(doc.data()),id:doc.id});} catch { /* Skip malformed legacy events. */ }
    }
    return items;
  }
  function restart(s) {
    if(!active(s))return;
    stop(s);showSettings(s);
    const p=prefs(s);
    if(!p.enabled)return;
    s.day=today();s.month=null;
    const version=s.version;
    const valid=()=>active(s)&&s.version===version;
    const col=collection(s);
    if(p.month && Number(s.day.slice(8))<=7){
      const month=previousMonth();
      col.where('timestamp','>=',month+'-01T00:00').where('timestamp','<',s.day.slice(0,7)+'-01T00:00')
        .orderBy('timestamp','desc').limit(2).get().then(snap=>{
          if(valid() && !snap.metadata?.fromCache && unpack(snap).some(r=>!TimeData.isStart(r))) {
            s.month=month;void tick(s);
          }
        }).catch(()=>{});
    }
    const since=TimeData.shiftDate(s.day,p.work?-35:-1);
    if(p.work || p.evening) {
      s.unsubscribe=col.where('timestamp','>=',since+'T00:00').where('timestamp','<',TimeData.shiftDate(s.day,1)+'T00:00')
        .orderBy('timestamp','desc').limit(p.work?250:10).onSnapshot({includeMetadataChanges:true},snap=>{
          if(!valid())return;
          s.loaded=!snap.metadata?.fromCache && !snap.metadata?.hasPendingWrites;
          if(s.loaded) {s.items=unpack(snap);void tick(s);}
        },()=>{if(valid()){s.loaded=false;status('Promemoria in pausa. Riapri Tempus quando sei online.');}});
    } else s.loaded=true;
    s.timer=setInterval(()=>{showSettings(s);void tick(s);},30000);
  }
  async function clockOut(s,job) {
    // Re-check the actual pair and the entry on the server before adding a
    // new record. Concurrent clicks for this entry share an idempotency key.
    const col=collection(s);
    const day=job.entry.slice(0,10);
    const snap=await col.where('timestamp','>=',day+'T00:00').where('timestamp','<',TimeData.shiftDate(day,1)+'T00:00')
      .orderBy('timestamp','desc').limit(250).get({source:'server'});
    const pairs=R.workPairs(SettingsService.templatePairs());
    const pair=pairs.find(p=>p.out.id===job.pairId && p.out.location===job.place);
    if(!active(s) || !pair || !R.plan({items:unpack(snap),pairs:[pair]}).some(j=>j.kind==='work' && j.entry===job.entry))
      throw Error('Ingresso già chiuso o modificato.');
    const ref=col.doc('time-out-'+job.entry.replace(/[^0-9]/g,''));
    const entry=unpack(snap).find(r=>r.timestamp===job.entry);
    if(!entry) throw Error('Ingresso non disponibile.');
    await db.runTransaction(async tx=>{
      const [old,original]=await Promise.all([tx.get(ref),tx.get(col.doc(entry.id))]);
      if(old.exists || !original.exists || !active(s) || !prefs(s).enabled || !prefs(s).work ||
          Date.now()>=job.until || TimeData.activity(original.data()).timestamp!==job.entry)
        throw Error('Uscita già presente o avviso scaduto.');
      tx.set(ref,TimeData.activity({activity:pair.out.name,...(pair.legacy?{}:{location:pair.out.location,direction:'out'}),
        tag:pair.out.tag,timestamp:getLocalISODateTimeNow()}));
    });
  }
  async function handle(s,id,action,reveal=false) {
    const t=getTicket(s,id);
    if(!t){if(active(s))showToast('Avviso scaduto.');return;}
    const j=t.job;
    if(action==='open' || (action==='primary' && prefs(s).private && !reveal)) return inline(s,t,true);
    hide(s);
    if(j.test){status('Prova completata. Nessun dato modificato.');return showToast('Solo una prova. Nessuna attività salvata.');}
    if(action==='skip')return;
    if(action==='delay') {
      const h=history(s);
      const retry=j.kind==='month'?new Date().setHours(18,0,0,0):Date.now()+900000;
      if(h.count>=2 || retry>=j.until || retry<=Date.now())return showToast('Non è più possibile rinviare questo avviso.');
      write(s,'history',{...h,sent:{...h.sent,[j.key]:retry}});
      return showToast('Promemoria rinviato.');
    }
    if(action!=='primary')return;
    if(j.kind==='month') return navigate('pages/statistics.html#wrapped/'+j.month);
    if(j.kind==='evening') {
      if(typeof showManual==='function')return showManual(true);
      return navigate('index.html#inserimento');
    }
    if(j.kind==='work') {
      try {await clockOut(s,j);if(active(s)) showToast('Uscita registrata.');}
      catch(e){if(active(s))showToast(e.code?'Controlla la giornata e la connessione.':e.message,3500);}
    }
  }
  if(section) {
    fold.onclick=()=>expand(options.hidden);
    section.addEventListener('change',async e=>{
      const s=session, key=e.target.dataset.reminder;
      if(!key || !active(s))return;
      const p=prefs(s);p[key]=e.target.checked;
      if(key==='enabled' && p.enabled && !p.work && !p.evening && !p.month) p.work=true;
      if(!p.work && !p.evening && !p.month)p.enabled=false;
      write(s,'options',p);
      hide(s);void closeAlerts();
      if(key==='enabled') expand(p.enabled);
      const request=key==='enabled' && p.enabled && permission()==='default';
      showSettings(s);
      if(request) {
        try {await Notification.requestPermission();}catch { /* Keep in-app alerts. */ }
      }
      if(!active(s)) return;
      restart(s);
      status(p.enabled?'Preferenze salvate. La prova usa dati di esempio.':'Avvisi automatici disattivati.');
    });
    $('#nrTest').onclick=async()=>{
      const s=session;
      if(!active(s))return;
      const btn=$('#nrTest');
      btn.disabled=true;
      try {
        if(permission()==='default')try{await Notification.requestPermission();}catch{}
        if(active(s)) {showSettings(s);await deliver(s,sample($('#nrSample').value));}
      }finally{btn.disabled=false;}
    };
  }
  navigator.serviceWorker?.addEventListener('message',e=>{
    const s=session;
    if(e.origin!==location.origin || !e.data?.ticket)return;
    if(e.data.type==='time-check')e.ports[0]?.postMessage(!!getTicket(s,e.data.ticket));
    if(e.data.type==='time-click' && active(s))void handle(s,e.data.ticket,e.data.action);
  });
  auth.onAuthStateChanged(async user=>{
    if(user?.uid!==auth.currentUser?.uid)return;
    if(session) {hide(session);stop(session);void closeAlerts();}
    card.hidden=true;card.replaceChildren();session=null;
    if(!user) {void closeAlerts();return;}
    const s=session={uid:user.uid,version:0,items:[]};
    await window.firebaseReady;
    if(!active(s))return;
    const hash=location.hash;
    if(section){expand(hash==='#notifiche');status('La prova usa dati di esempio.');showSettings(s);}
    restart(s);
    const match=hash.match(/^#avviso\/([a-f0-9-]{36})$/);
    if(match || hash==='#inserimento') {
      window.history.replaceState(null,'',location.pathname+location.search);
      if(match)void handle(s,match[1],'open');
      else if(typeof showManual==='function')showManual(true);
    }
  });
  window.addEventListener('storage',e=>{
    if(active(session) && e.key?.endsWith(':reminder_options')) {card.hidden=true;restart(session);}
  });
  window.addEventListener('time-preferences',()=>{
    if(active(session)){showSettings(session);void tick(session);}
  });
  document.addEventListener('visibilitychange',()=>{
    if(active(session) && !document.hidden) {showSettings(session);void tick(session);}
  });
})();
