/* The rehearsal has its own controls. It never submits the Home form. */
const Guide=(()=>{
  'use strict';
  const dialog=$('#guide'), page=$('#guidePage'), error=$('#guideError');
  const back=$('#guideBack'), exit=$('#guideExit');
  const examples=[['Inglese','Study','📚'],['Cena','Survive','🍽️'],['Corsa','Exercise','🏃'],['Lettura','Entertainment','📖']];
  const sequence=['welcome','out','in','manual','entry','result','review','buttons','start','build','summary'];
  const phases=[0,1,1,2,2,2,3,4,4,4,4];
  const duration=m=>[m>=60?Math.floor(m/60)+'h':'',m%60 || !m?m%60+'m':''].filter(Boolean).join(' ');
  const clock=t=>t.slice(11,16);
  const escape=escapeHtml;
  const button=(action,label,cls='primary')=>'<button type="button" class="'+cls+'" data-do="'+action+'">'+label+'</button>';
  const heading=(title,body)=>'<h2 id="guideHeading" tabindex="-1">'+title+'</h2><p>'+body+'</p>';
  const line=(time,name,amount)=>'<div class="g-line"><time>'+time+'</time><span>'+escape(name)+'</span><b>'+amount+'</b></div>';
  let uid=null, ready=false, hasData=null, step='', pending=null, busy=false;
  let demo, period, custom, saved, version=0;
  let practice=false, draft=null, last=null;
  const tagNames=()=>practice?SettingsService.DEFAULT_TAGS.map(t=>t.name):SettingsService.getTagNames();
  const active=()=>!!uid && uid===auth.currentUser?.uid;
  const collection=()=>db.collection('users/'+uid+'/activities');

  function lock(value) {
    busy=value;
    page.inert=value;
    exit.disabled=back.disabled=value;
    dialog.setAttribute('aria-busy',String(value));
  }
  function dismiss(success=false) {
    const request=pending;
    pending=null;
    version++;
    lock(false);
    dialog.close();
    page.replaceChildren();
    error.textContent='';
    step=''; demo=null; custom=null; draft=null; practice=false;
    if(request) request.resolve(success);
  }
  function stop() {
    dismiss();
    uid=null; ready=false; hasData=null;last=null;
    $('#ongoing').hidden=true;
    $('#ongoingName').textContent=$('#ongoingHint').textContent='';
  }
  function attach(id) {
    uid=id;
    if (location.hash==='#prova-guida') openPreview();
    else if (location.hash==='#come-iniziare') open();
    else if (UserStorage.get('guidePending',id)) open();
  }
  function requested(id) {
    if (auth.currentUser?.uid!==id) return;
    UserStorage.set('guidePending',id,true);
    if(uid===id && !dialog.open) open();
  }
  function loaded(id) {
    if(uid!==id || !active()) return;
    ready=true;
    if(!practice && step==='buttons') render();
  }
  function observe(id,record) {
    if(uid!==id || !active()) return;
    const changed=hasData!==!!record;
    hasData=!!record;last=record;
    paintReminder();
    if(changed && !practice && step==='start' && !busy) render();
  }
  function openPreview() { open(true); }
  function open(trial=false) {
    if((!trial && !active()) || dialog.open) return;
    practice=trial;
    if(['#come-iniziare','#prova-guida'].includes(location.hash)) history.replaceState(null,'',location.pathname+location.search);
    demo={name:'Inglese',end:'18:30',tag:'',minutes:30};
    custom=[{name:'',tag:''},{name:'',tag:''}];
    saved=false;period=1;
    go('welcome');
  }
  function leave() {
    if(busy) return;
    if(!practice && !pending && active()) {
      UserStorage.set('guidePending',uid,false);
      if(step==='start') {
        UserStorage.set('guideDismissed',uid,true);
        $('#firstSteps').hidden=true;
      }
    }
    dismiss();
  }
  function go(name) { step=name; render(); }
  function render() {
    const i=sequence.indexOf(step),phase=phases[i];
    dialog.dataset.step=step;
    exit.textContent=i<0?'Annulla':i>=7?'Chiudi':'Salta';
    back.hidden=i<=0 || (step==='start' && saved);
    dialog.querySelector('.g-progress').hidden=i<0;
    dialog.querySelectorAll('.g-progress i').forEach((el,k)=>el.classList.toggle('done',k<=phase));
    error.textContent='';
    const views={welcome, out:quick, in:quick, manual:quick, entry:form, result, review, buttons, start, build, summary, interval};
    const label=practice?'Prova · Nessun salvataggio':i<0?'Primo inserimento':i===0?'Benvenuto su Tempus':i<7?'Esempio · Nessun salvataggio':'Il tuo account';
    page.innerHTML='<div class="g-kicker">'+label+'</div>'+views[step]();
    if(step==='buttons' && (ready||practice)) bindButtons();
    const list=page.querySelector('.g-list');
    if(list) list.scrollTop=list.scrollHeight;
    if(!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
    $('#guideHeading').focus({preventScroll:true});
  }
  function welcome() {
    return heading('Dove finisce il tuo tempo?','Ti sembra che non resti mai tempo per i tuoi obiettivi? Registra quello che hai appena finito e scopri dove puoi fare spazio.')+
      '<div class="g-hero"><div class="g-dial"><strong>30<small> min</small></strong></div>'+
      '<div class="g-trip"><span>17:30<br><b>Esci dal lavoro</b></span><i>→</i><span>18:00<br><b>Arrivi a casa</b></span></div></div>'+
      '<p><b>Quando finisci, scegli l’attività.</b> Tempus calcola la durata dall’ultimo evento. Prova con una giornata di esempio, senza salvare nulla.</p>'+
      button('next','Prova una giornata →')+button('setup','Vai alla configurazione','g-link');
  }
  function quick() {
    const out=step==='out', home=step==='in';
    const copy=out?['Sono le 17:30. Esci dall’ufficio.','Hai ripreso il lavoro alle 13:30. Tocca <b>OUT Ufficio</b> per chiudere le 4 ore di lavoro con il tag Work.']:
      home?['Sono le 18:00. Sei a casa.','Tocca <b>IN Casa</b> all’arrivo. Il tag Survive descrive i 30 minuti di tragitto dalle 17:30, non il tempo che passerai a casa.']:
      ['Hai finito di studiare.','Sono le 18:30. Hai studiato inglese da quando sei rientrato. Manca il pulsante? Tocca <b>Altra attività</b>.'];
    const chip=(name,dir,emoji,selected)=>'<button type="button" class="template-chip '+dir+(selected?' g-target':'')+'" '+
      (selected?'data-do="next"':'disabled')+' aria-label="'+dir.toUpperCase()+' '+name+'"><span class="tpl-dot"></span>'+emoji+' '+name+'</button>';
    return heading(...copy)+'<div class="g-stage">'+
      '<div class="templates-header"><b>Inserimento rapido</b><span>Modifica</span></div>'+
      '<div class="tpl-col-headers"><div class="tpl-col-label in">▶ IN</div><div class="tpl-col-label out">◀ OUT</div></div>'+
      '<div class="tpl-pairs-grid"><div class="tpl-pair-row">'+chip('Casa','in','🏠',home)+chip('Casa','out','🏠',false)+'</div>'+
      '<div class="tpl-pair-row">'+chip('Ufficio','in','💼',false)+chip('Ufficio','out','💼',out)+'</div></div>'+
      '<div class="g-solo"><span>🏋️ Palestra</span><span>🌅 Sveglia</span></div>'+
      (out||home?'<button disabled>＋ Altra attività</button>':button('next','＋ Altra attività','primary g-target'))+'</div>'+
      '<div class="g-history">'+(out?line('13:30','IN Ufficio','Ripresa'):line('17:30','OUT Ufficio','4h · Work'))+
      (!out&&!home?line('18:00','IN Casa','30m · Survive'):'')+'</div>'+
      (home?'<p class="g-note"><b>Survive</b> raggruppa le necessità quotidiane come mangiare, lavarsi, camminare per spostarsi o andare al lavoro. Puoi separarle con tag come Food.</p>':'');
  }
  function form() {
    return heading('Ora prova il manuale.','Il nome dice cosa hai fatto. L’ora indica quando hai finito. Per l’inglese seleziona il tag <b>Study</b>, poi aggiungi l’attività.')+
      '<div class="g-stage g-form"><label>Attività<input id="gName" maxlength="60" value="'+escape(demo.name)+'"></label>'+
      '<div class="g-pair"><label>Ora di fine<input type="time" id="gEnd" min="18:01" max="22:00" value="'+demo.end+'"></label>'+
      '<label>Tag<select id="gTag" class="g-target"><option value="">Tag</option>'+
      ['Study','Survive','Work','Exercise'].map(t=>'<option '+(demo.tag===t?'selected':'')+'>'+t+'</option>').join('')+'</select></label></div>'+
      '<p id="gHint" class="g-note" aria-live="polite">Puoi correggere l’orario anche più tardi. Qui il punto di partenza è 18:00.</p>'+
      button('tryAdd','＋ Aggiungi attività')+'</div>';
  }
  function result() {
    return heading('Hai appena trovato <em>'+duration(demo.minutes)+'</em> per te.','Il tragitto e lo studio sono separati. Tempus ricostruisce la giornata a ogni inserimento.')+
      '<div class="g-history">'+line('17:30','OUT Ufficio','4h · Work')+line('18:00','IN Casa','30m · Survive')+
      line(demo.end,demo.name,duration(demo.minutes)+' · Study')+'</div>'+
      '<p>Tocca <b>Statistiche</b> per vedere quanto conta quel tempo in una settimana o in un mese.</p>'+
      '<div class="g-stage g-nav"><b><img src="assets/icons/icon-192.png?v=1215" width="21" height="21" style="border-radius:23%;vertical-align:middle" alt=""> Tempus</b>'+button('next','Statistiche','g-target')+'<span>⚙</span></div>';
  }
  function review() {
    const minutes=demo.minutes;
    const values=Array.from({length:period},(_,i)=>i%7<5?minutes:0);
    const total=values.reduce((a,b)=>a+b,0);
    const tabs=[[1,'1 giorno'],[7,'7 giorni'],[30,'30 giorni']].map(([n,label])=>
      '<button data-period="'+n+'" aria-pressed="'+(period===n)+'">'+label+'</button>').join('');
    const graph=period===1?'<div class="g-history">'+line('07:30','Sveglia','7h 30m')+line('08:00','OUT Casa','30m')+
      line('08:30','IN Ufficio','30m')+line('12:30','Pausa pranzo','4h · Work')+line('13:30','Fine pranzo','1h')+
      line('17:30','OUT Ufficio','4h · Work')+line('18:00','IN Casa','30m')+line(demo.end,demo.name,duration(minutes))+
      line('22:30','Fine serata',duration(270-minutes))+line('00:00','Sonno','1h 30m')+'</div>':
      '<div class="g-graph" aria-hidden="true">'+values.map(v=>'<i class="'+(v?'active':'')+'"></i>').join('')+'</div>'+
      '<p class="g-note">'+values.filter(Boolean).length+' giorni di studio su '+period+' · Fine settimana liberi</p>';
    return heading('E se continuassi così?',period===1?'Questa è una giornata completa. Tocca <b>7 giorni</b> per vedere cosa succede ripetendo lo studio dal lunedì al venerdì.':
      period===7?'Anche una sessione breve si somma alle altre. Ora guarda <b>30 giorni</b>.':'In Archivio Wrapped puoi rivivere ogni mese e scegliere cosa seguire nei prossimi 7 giorni.')+
      '<div class="g-tabs">'+tabs+'</div><div class="g-metric"><strong>'+duration(total)+'</strong><span>di studio</span></div>'+graph+
      button(period===30?'next':'longer',period===30?'Crea i tuoi pulsanti →':period===1?'Vedi 7 giorni →':'Vedi 30 giorni →');
  }
  function buttons() {
    const intro=heading('Cosa fai spesso?','Se vuoi, prepara fino a due pulsanti. Scegli un esempio o scrivi il nome e abbina il tag del tempo appena trascorso.');
    if(!ready && !practice) return intro+'<p>Carico i tuoi tag…</p>'+button('later','Più tardi','g-link');
    const tags=tagNames();
    if(!tags.length) return intro+'<p>Prima crea un tag in Impostazioni → Gestione tag.</p>'+button('later','Continua');
    const suggestions=examples.map(([name,tag,emoji],i)=>tags.includes(tag)?
      button('pick'+i,emoji+' '+name,'g-pick'):'').join('');
    return intro+'<div class="g-picks">'+suggestions+'</div>'+
      custom.map((row,i)=>'<div class="g-pair"><label>Attività '+(i+1)+'<input id="gName'+i+'" maxlength="60" placeholder="Es. Lettura" value="'+escape(row.name)+'"></label>'+
        '<label>Tag<select id="gTag'+i+'"><option value="">Tag</option>'+tags.map(t=>'<option '+(row.tag===t?'selected':'')+'>'+escape(t)+'</option>').join('')+'</select></label></div>').join('')+
      '<p class="g-note">'+(practice?'Questi pulsanti valgono solo per la prova.':'Con <b>Salva</b> aggiungi solo pulsanti al tuo account.')+' Per le attività occasionali usa il manuale. Potrai cambiare tag e pulsanti nelle Impostazioni.</p>'+
      button('save',practice?'Prova questi pulsanti':'Salva pulsanti')+button('later','Più tardi','g-link');
  }
  function bindButtons() {
    const full=custom.every(t=>t.name);
    page.querySelectorAll('.g-pick').forEach(b=>{
      const name=examples[Number(b.dataset.do.slice(4))][0];
      const selected=custom.some(t=>t.name===name);
      b.disabled=full&&!selected;
      b.setAttribute('aria-pressed',String(selected));
    });
    page.querySelector('[data-do=save]').disabled=!custom.some(t=>t.name.trim() || t.tag);
  }
  function start() {
    const time=clock(getLocalISODateTimeNow());
    const intro=saved?'Pulsanti salvati. ':'';
    if(practice || hasData===false) return heading('Cosa hai già finito oggi?',intro+'Parti da mezzanotte e aggiungi gli eventi in ordine. Se stai ancora lavorando, lascia aperto il lavoro.')+
      '<div class="g-gap"><b>00:00 – '+time+'</b><span>Da ricostruire</span></div>'+
      '<details class="g-example"><summary>Esempio alle 13:00</summary>'+
      line('08:00','Sveglia','8h · Sleep')+line('08:30','Tragitto','30m · Survive')+
      '<p class="g-note">Dalle 08:30 alle 13:00 hai studiato? Segna 4h 30m di Study. Sei ancora in ufficio? Scegli «È in corso» e registra Work quando esci.</p></details>'+
      button('build',draft?'Riprendi la giornata →':'Ricostruisci la giornata →')+
      (practice?'':button('now','Inizia solo da adesso','g-secondary')+
      '<p class="g-note">Se inizi ora si salva solo l’orario di partenza. Le ore precedenti restano non tracciate.</p>'+
      button('manual','Inserisci un solo evento','g-link'));
    if(hasData===null) return heading('Prepariamo la giornata','Controllo se ci sono già registrazioni. Se sei offline puoi riaprire la guida dalle Impostazioni.')+button('done','Vai a Oggi');
    const tip=UserStorage.get('confirmQuickTime',uid,true)===false
      ?'Quando finisci, tocca un pulsante rapido per salvare subito.'
      :'Quando finisci, tocca un pulsante rapido e conferma l’ora con Salva. Puoi anche digitare 1830 per le 18:30.';
    return heading('Pronto per oggi.',intro+tip+' La guida resta disponibile in Impostazioni.')+
      button('manual','Apri inserimento manuale')+button('done','Vai a Oggi','g-link');
  }
  // The reconstruction is a private draft until the final confirmation.
  const until=()=>draft.rows.at(-1)?.timestamp || draft.date+'T00:00';
  const localNow=()=>getLocalISODateTimeNow();
  const span=(a,b)=>Math.max(0,Math.round((Date.parse(b)-Date.parse(a))/60000));
  const blank=()=>({activity:'',tag:'',end:''});
  function newDay() {
    draft={date:localNow().slice(0,10),rows:[],form:blank(),ongoing:null};
    go('build');
  }
  function draftList() {
    let from=draft.date+'T00:00';
    const items=draft.rows.map(r=>{
      const row='<div class="g-slice"><span>'+clock(from)+' – '+clock(r.timestamp)+'</span><b>'+escape(r.activity)+
        '</b><small>'+duration(span(from,r.timestamp))+' · '+escape(r.tag)+'</small></div>';
      from=r.timestamp;
      return row;
    }).join('');
    const now=localNow();
    const total=span(draft.date+'T00:00',now);
    const progress=total?Math.min(100,span(draft.date+'T00:00',from)*100/total):0;
    return '<div class="g-plan"><div class="g-meter" aria-hidden="true"><i style="width:'+progress+'%"></i></div>'+
      (items?'<div class="g-list">'+items+'</div>':'')+
      (from<now || !items?'<div class="g-gap"><b>'+clock(from)+' – '+clock(now)+'</b><span>'+
        (draft.ongoing?'In corso':step==='build'?'Da completare':'Ancora aperto')+'</span></div>':'')+'</div>';
  }
  function choices() {
    const tags=tagNames();
    const options=[['Sveglia','Sleep'],['Tragitto','Survive'],['Studio','Study'],['Lavoro','Work']];
    if(saved || practice) custom.filter(r=>r.name.trim() && r.tag).forEach(r=>options.push([r.name,r.tag]));
    return options.filter(([,tag])=>tags.includes(tag));
  }
  function build() {
    const row=draft.form;
    const shortcuts=choices().map(([name],i)=>button('activity'+i,escape(name),'g-pick')).join('');
    return heading('Dalle '+clock(until())+' in poi','Scegli cosa hai fatto e quando hai finito. Per esempio, «Sveglia» chiude il sonno.')+
      draftList()+(draft.rows.length?button('undo','Correggi l’ultima voce','g-link'):'')+
      '<div class="g-picks">'+shortcuts+'</div>'+
      '<label>Attività<input id="gActivity" value="'+escape(row.activity)+'" maxlength="60" placeholder="Es. Colazione" autocomplete="off"></label>'+
      '<div class="g-pair"><label>Tag<select id="gActivityTag"><option value="">Scegli</option>'+
      tagNames().map(t=>'<option '+(row.tag===t?'selected':'')+'>'+escape(t)+'</option>').join('')+
      '</select></label><label>Ora di fine<input type="time" id="gUntil" value="'+row.end+'" max="'+clock(localNow())+'"></label></div>'+
      '<div class="g-actions">'+button('append','Aggiungi alla bozza')+button('ongoing','È in corso','g-secondary')+'</div>'+
      (draft.rows.length?button('reviewDay','Riepilogo e salvataggio →','g-link'):'')+
      '<p class="g-note">Se stai ancora svolgendo l’attività, lascia vuota l’ora di fine. Nessun evento viene salvato in questo passaggio.</p>';
  }
  function readRow() {
    draft.form={activity:$('#gActivity').value,tag:$('#gActivityTag').value,end:$('#gUntil').value};
  }
  function addRow(ongoing) {
    readRow();
    const {activity,tag,end}=draft.form;
    if(!activity.trim() || !tagNames().includes(tag)) return error.textContent='Scrivi l’attività e scegli un tag.';
    if(ongoing) {
      if(end) return error.textContent='Se è in corso, cancella l’ora di fine.';
      draft.ongoing={activity:activity.trim(),tag,from:until()};
      return go('summary');
    }
    const timestamp=draft.date+'T'+end;
    if(!TimeData.validTimestamp(timestamp) || new Date(timestamp).getHours()!==Number(end.slice(0,2)) ||
        !span(until(),timestamp) || timestamp>localNow()) {
      return error.textContent='Scegli un’ora dopo le '+clock(until())+' ed entro le '+clock(localNow())+'.';
    }
    if(draft.rows.length>=100) return error.textContent='Salva queste voci. Puoi continuare dalla Home.';
    draft.rows.push(TimeData.activity({activity,tag,timestamp}));
    draft.form=blank();
    if(clock(timestamp)===clock(localNow())) return go('summary');
    render();
  }
  function reminderText(row) {
    return row.tag==='Work'?'Quando finisci, premi OUT Ufficio se usi il pulsante predefinito o inserisci la fine con il tag Work.':
      'Al termine registra l’attività con il tag '+row.tag+'.';
  }
  function summary() {
    const current=draft.ongoing, count=draft.rows.length;
    const label=count===1?'1 attività conclusa':count+' attività concluse';
    return heading('La tua giornata finora',label+' · Tempo tracciato <b>'+duration(span(draft.date+'T00:00',until()))+'</b>')+
      draftList()+(current?'<div class="g-current"><strong>'+escape(current.activity)+' · dalle '+clock(current.from)+'</strong><p>'+
        escape(reminderText(current))+'</p><p class="g-note">Non entra ancora nei totali. Il promemoria resta nella Home di questa sessione.</p></div>':
        '<p class="g-note">Il prossimo evento chiuderà il tempo dalle '+clock(until())+'.</p>')+
      (practice?'<p class="g-note">Questa prova si chiude senza scrivere nel tuo account.</p>':
        '<p class="g-note">Salvi l’inizio alle 00:00 e solo le attività concluse. Puoi correggere gli orari dalla Home.</p>')+
      button('saveDay',practice?'Termina la prova':count?'Salva la giornata':'Conferma inizio alle 00:00')+
      button('changeDay','Torna alla bozza','g-link');
  }
  function paintReminder() {
    const box=$('#ongoing');
    box.hidden=true;
    if(!active()) return;
    const row=UserStorage.get('guideOngoing',uid);
    if(!row || !TimeData.validTimestamp(row.from) || typeof row.activity!=='string' || typeof row.tag!=='string') return;
    if(last?.timestamp?.slice(0,16)>row.from.slice(0,16) || row.from.slice(0,10)<TimeData.shiftDate(localNow().slice(0,10),-1)) {
      UserStorage.set('guideOngoing',uid,null);
      return;
    }
    $('#ongoingName').textContent=row.activity+' · in corso dalle '+clock(row.from);
    $('#ongoingHint').textContent=reminderText(row);
    box.hidden=false;
  }
  $('#ongoingDismiss').onclick=()=>{
    if(active()) UserStorage.set('guideOngoing',uid,null);
    $('#ongoing').hidden=true;
  };
  $('#ongoingEdit').onclick=()=>{
    if(!active()) return;
    const row=UserStorage.get('guideOngoing',uid);
    if(!row) return;
    if($('#activity').value || $('#tag').value || customTime) {
      showManual(true);
      return showToast('Completa prima l’inserimento già aperto.');
    }
    $('#activity').value=row.activity;
    $('#tag').value=row.tag;
    $('#dateTime').value=localNow();
    showManual(true);
  };
  function interval() {
    const r=pending.record;
    return heading('Quando hai iniziato?',escape(r.activity)+' · <b>'+escape(r.tag)+'</b><br>Il tuo primo evento termina alle <b>'+clock(r.timestamp)+'</b> del '+r.timestamp.slice(0,10).split('-').reverse().join('/')+'.')+
      '<label>Ora di inizio<input id="gFrom" type="time" required max="'+clock(r.timestamp)+'"></label>'+
      button('midnight','Dalle 00:00','g-secondary')+
      '<div class="g-history" id="gPreview" aria-live="polite">Scegli da che ora contare. Il tempo precedente resterà non tracciato.</div>'+
      button('confirm','Conferma e salva');
  }
  function preview() {
    const r=pending.record, from=$('#gFrom').value, stamp=r.timestamp.slice(0,11)+from;
    const minutes=(Date.parse(r.timestamp)-Date.parse(stamp))/60000;
    const valid=TimeData.validTimestamp(stamp) && minutes>0 &&
      new Date(stamp).getHours()===Number(from.slice(0,2));
    $('#gPreview').textContent=valid?from+' → '+clock(r.timestamp)+' · '+duration(minutes)+' di '+r.tag:
      'Scegli un’ora valida prima delle '+clock(r.timestamp)+'.';
    return valid?stamp:null;
  }

  // Only an explicit confirmation can add a real reference point. This fixed
  // document ID makes simultaneous first submissions mutually exclusive.
  async function begin(timestamp,records=[]) {
    if(practice || !active()) throw Error('Salvataggio non disponibile.');
    const token=version;
    const col=collection(),ref=col.doc(TimeData.START_ID);
    const check=()=>{if(token!==version || !active() || hasData) throw Error('Controlla la giornata. Il tracciamento potrebbe essere già iniziato.');};
    check();
    if(!(await col.limit(1).get({source:'server'})).empty) throw Error('Hai già degli eventi. Torna a Oggi.');
    const ends=records.map(record=>({ref:col.doc(crypto.randomUUID()),record}));
    await db.runTransaction(async tx=>{
      const prior=await tx.get(ref);
      check();
      if(prior.exists) throw Error('Inizio già registrato. Torna a Oggi.');
      tx.set(ref,TimeData.trackingStart(timestamp));
      for(const row of ends) tx.set(row.ref,row.record);
    });
    if(token===version && active()) hasData=true;
    return ends;
  }
  // Existing accounts keep the normal one-tap path. Never infer an empty
  // history from an offline cache or from the absence of today's events.
  async function save(id,record) {
    if(!active() || uid!==id) return false;
    const token=version;
    if(hasData===null) {
      const snap=await collection().limit(1).get({source:'server'});
      if(token!==version || !active()) return false;
      if(hasData===null) hasData=!snap.empty;
    }
    if(hasData || clock(record.timestamp)==='00:00') return collection().add(record);
    if(dialog.open) return false;
    if(Date.parse(record.timestamp)>Date.now()) {showToast('Scegli un orario già trascorso.');return false;}
    return new Promise(resolve=>{
      pending={resolve,record};
      go('interval');
    });
  }
  async function commit(action) {
    const token=version;
    lock(true);
    try {
      await action();
    } catch(e) {
      if(token===version && active()) error.textContent=e.code?'Salvataggio non riuscito. Controlla la connessione e riprova.':e.message;
    } finally { if(token===version) lock(false); }
  }
  page.addEventListener('input',()=>{
    error.textContent='';
    if(step==='interval') preview();
    if(step==='build') readRow();
    if(step==='entry') {
      demo.name=$('#gName').value;
      demo.end=$('#gEnd').value;
      demo.tag=$('#gTag').value;
      const ok=demo.tag==='Study';
      $('#gTag').classList.toggle('g-target',!ok);
      page.querySelector('[data-do=tryAdd]').classList.toggle('g-target',ok);
      $('#gHint').textContent=ok?'Study raccoglie il tempo dedicato allo studio.':'Per questa prova scegli Study.';
    }
    if(step==='buttons') {
      custom.forEach((row,i)=>{row.name=$('#gName'+i).value;row.tag=$('#gTag'+i).value;});
      bindButtons();
    }
  });
  page.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b || busy || (!practice && !active()) || b.disabled) return;
    const action=b.dataset.do;
    if(b.dataset.period) {period=Number(b.dataset.period);return render();}
    if(action==='longer') {period=period===1?7:30;return render();}
    if(action==='next') return go(sequence[sequence.indexOf(step)+1]);
    if(action==='setup') return go('buttons');
    if(action==='later') return go('start');
    if(action==='build') {
      if(!draft || draft.date!==localNow().slice(0,10)) return newDay();
      return go('build');
    }
    if(step==='build' || step==='summary') {
      if(draft.date!==localNow().slice(0,10)) {
        page.innerHTML=heading('È iniziato un nuovo giorno.','Le voci di ieri non sono state salvate. Puoi registrarle manualmente dalla Home.')+button('build','Riparti da oggi');
        back.hidden=true;
        return;
      }
      if(action.startsWith('activity')) {
        const [name,tag]=choices()[Number(action.slice(8))];
        $('#gActivity').value=name;
        $('#gActivityTag').value=tag;
        readRow();error.textContent='';
        return;
      }
      if(action==='append' || action==='ongoing') return addRow(action==='ongoing');
      if(action==='undo') {
        const {activity,tag,timestamp}=draft.rows.pop();
        draft.form={activity,tag,end:clock(timestamp)};
        return render();
      }
      if(action==='reviewDay') {
        readRow();
        if(Object.values(draft.form).some(Boolean)) return error.textContent='Aggiungi la voce in bozza o indica che è ancora in corso.';
        return go('summary');
      }
      if(action==='changeDay') {draft.ongoing=null;return go('build');}
      if(action==='saveDay') {
        if(practice) {leave();return showToast('Prova terminata. Nessun dato salvato.');}
        const token=version;
        return commit(async()=>{
          await begin(draft.date+'T00:00',draft.rows);
          if(version!==token || !active()) return;
          if(draft.ongoing) {
            UserStorage.set('guideOngoing',uid,draft.ongoing);
            paintReminder();
          }
          UserStorage.set('guidePending',uid,false);
          $('#firstSteps').hidden=true;
          dismiss();
          showToast('Giornata salvata.');
        });
      }
    }
    if(action==='done') return leave();
    if(action==='manual') {leave();return showManual(true);}
    if(action==='tryAdd') {
      if(!demo.name.trim()) return error.textContent='Scrivi il nome dell’attività.';
      if(!demo.end || !$('#gEnd').validity.valid) return error.textContent='Per la prova scegli un orario tra le 18:01 e le 22:00.';
      if(demo.tag!=='Study') return error.textContent='Per questo esempio scegli il tag Study.';
      demo.minutes=(Number(demo.end.slice(0,2))-18)*60+Number(demo.end.slice(3));
      return go('result');
    }
    if(action.startsWith('pick')) {
      const [name,tag]=examples[Number(action.slice(4))];
      const used=custom.find(t=>t.name===name);
      if(used) Object.assign(used,{name:'',tag:''});
      else Object.assign(custom.find(t=>!t.name),{name,tag});
      return render();
    }
    if(action==='save') {
      const entries=custom.filter(t=>t.name.trim() || t.tag).map(t=>({...t,emoji:examples.find(x=>x[0]===t.name)?.[2]}));
      if(practice) return go('start');
      const token=version;
      return commit(async()=>{
        await SettingsService.addGuideTemplates(uid,entries);
        if(version!==token || !active()) return;
        saved=true;refreshPreferences();go('start');
      });
    }
    if(action==='midnight') {$('#gFrom').value='00:00';return preview();}
    if(action==='now' || action==='confirm') {
      const now=action==='now';
      const stamp=now?getLocalISODateTimeNow():preview();
      if(!stamp) return;
      const token=version;
      return commit(async()=>{
        const ends=await begin(stamp,now?[]:[pending.record]);
        if(version!==token || !active()) return;
        UserStorage.set('guidePending',uid,false);
        $('#firstSteps').hidden=true;
        dismiss(ends[0]?.ref || true);
        if(now) showToast('Si conta dalle '+clock(stamp)+'. Registra la prossima attività quando finisci.');
      });
    }
  });
  exit.onclick=leave;
  back.onclick=()=>{
    if(busy) return;
    if(step==='summary') draft.ongoing=null;
    go(sequence[sequence.indexOf(step)-1]);
  };
  dialog.addEventListener('cancel',e=>{e.preventDefault();leave();});
  dialog.addEventListener('touchstart',e=>e.stopPropagation(),{passive:true});
  $('#startGuide').onclick=e=>{e.preventDefault();open();};
  window.addEventListener('hashchange',()=>{
    if(location.hash==='#come-iniziare')open();
    if(location.hash==='#prova-guida')openPreview();
  });
  return {attach,requested,loaded,observe,stop,save,openPreview};
})();
