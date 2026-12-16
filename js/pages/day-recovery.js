// Drafts belong to the open dialog. Only the reviewed additions are written.
const DayRecovery=(()=>{
  const dialog=$('#recoverDialog'), form=$('#recoveryForm'), date=$('#recoverDate');
  const rows=$('#recoverRows'), status=$('#recoverStatus'), submit=$('#recoverSubmit');
  const nightRows=$('#nightRows');
  const info=$('#routineInfo'), choices=$('#routineChoices'), copyDate=$('#copyDate');
  const remember=$('#rememberDay');
  const today=()=>getLocalISODateTimeNow().slice(0,10);
  const title=r=>(r.activity || r.name)+(r.direction?' · '+r.direction.toUpperCase():'');
  const time=r=>r.timestamp.slice(11,16);
  const pretty=day=>day.split('-').reverse().join('/');
  const minuteKey=r=>r.timestamp.slice(0,16);
  const shortDate=day=>pretty(day).slice(0,5);
  const duration=ms=>{
    const mins=Math.round(ms/60000);
    return [mins>=60?Math.floor(mins/60)+'h':'',mins%60 || !mins?mins%60+'m':''].filter(Boolean).join(' ');
  };
  let account=null, draft=null;
  const active=s=>!!s && draft===s && dialog.open && s.uid===auth.currentUser?.uid;
  const validDay=day=>TimeData.validDate(day) && day<=today();
  function element(tag,text) {
    const node=document.createElement(tag);
    if(text!=null)node.textContent=text;
    return node;
  }
  function line(row,extra) {
    const li=element('li');
    li.append(element('time',time(row)),element('span',title(row)+' · '+row.tag),element('small',extra));
    return li;
  }
  function decode(doc) {
    return {...TimeData.activity(doc.data()),id:doc.id};
  }
  async function loadDay(s,day,includeNext=false) {
    const snap=await s.col.where('timestamp','>=',day).where('timestamp','<',TimeData.shiftDate(day,includeNext?2:1))
      .orderBy('timestamp').get({source:'server'});
    if(snap.metadata?.hasPendingWrites)throw Error('Attendi la sincronizzazione e riprova.');
    return snap.docs.map(decode);
  }
  function fail(error) {
    return error.code?'Controlla la connessione e riprova.':error.message;
  }
  function blank(row) {
    return !row.clock.value && !row.name.value.trim() && !row.tag.value;
  }
  function hasDraft(s) {
    return s?.inputs.some(row=>!blank(row));
  }
  function clearDraft() {
    draft=null;
    rows.replaceChildren();
    nightRows.replaceChildren();
    $('#nightHint').textContent='';
    $('#nightEditor').hidden=true;
    choices.replaceChildren();
    $('#recoverExisting ol').replaceChildren();
    $('#recoverExisting summary').textContent='';
    $('#recoverPreview ol').replaceChildren();
    $('#recoverNames').replaceChildren();
    $('#useRoutine').textContent='';
    $('#localRoutine').hidden=true;
    info.textContent=status.textContent='';
    form.reset();
    date.value=copyDate.value='';
  }
  function edit(s) {
    s.review=null;
    $('#recoverEditor').hidden=false;
    $('#recoverPreview').hidden=$('#backToRows').hidden=true;
    submit.textContent='Rivedi giornata';
    status.textContent='';
  }
  function localRoutine(s) {
    const stored=UserStorage.get('dayRoutine',s.uid);
    s.local=[];
    if(Array.isArray(stored)) {
      try {
        s.local=stored.map(row=>{
          const nextDay=row.nextDay===true;
          const item=TimeData.activity({...row,timestamp:(nextDay?s.next:s.day)+'T'+row.time});
          return {...item,time:time(item),slot:Routines.slot(item),nextDay};
        });
      } catch {s.local=[];}
    }
    $('#localRoutine').hidden=!s.local.length;
    $('#useRoutine').textContent='La mia giornata tipo · '+s.local.length+' voci';
    const where=UserStorage.trusted()?'su questo dispositivo fino al logout':'per questa sessione';
    $('#rememberLabel').textContent=(s.local.length?'Sostituisci la mia giornata tipo':'Ricorda questa giornata tipo')+' '+where;
    remember.checked=remember.disabled=false;
  }
  $('#useRoutine').onclick=()=>{
    const s=draft;
    if(active(s))fill(s,s.local,'La tua giornata tipo.');
  };
  $('#forgetRoutine').onclick=()=>{
    const s=draft;
    if(!active(s) || !confirm('Dimenticare il modello locale? Le attività registrate resteranno intatte.'))return;
    UserStorage.set('dayRoutine',s.uid,null);
    localRoutine(s);
    info.textContent='Modello rimosso.';
  };
  function updateNight(s) {
    const visible=!!nightRows.childElementCount;
    $('#nightEditor').hidden=!visible;
    $('#newNightRow').textContent=visible?'＋ Altra riga del '+shortDate(s.next):'＋ Dopo mezzanotte · '+shortDate(s.next);
    if(!visible)return;
    const ends=s.inputs.filter(r=>!r.nextDay && r.clock.value).map(r=>r.clock.value);
    const from=ends.concat(s.saved.map(time)).sort().at(-1);
    const first=s.following[0];
    $('#nightHint').textContent=(from?
      'Ultima voce del '+shortDate(s.day)+' alle '+from+'. Se manca la fine di un’attività, aggiungila sopra.':
      'Aggiungi sopra l’attività conclusa prima di mezzanotte per fissare l’inizio della sessione.')+
      (first?' Prima voce già presente il '+shortDate(s.next)+' alle '+time(first)+'.':'');
  }
  function newRow(s,record,focus=false,nextDay=!!record?.nextDay) {
    const block=element('div');
    block.className='recovery-row';
    const clock=element('input'), name=element('input'), tag=element('select'), remove=element('button','×');
    clock.type='time';
    clock.value=record?.time || '';
    clock.setAttribute('aria-label','Ora di fine del '+shortDate(nextDay?s.next:s.day));
    clock.oninput=()=>updateNight(s);
    name.maxLength=500;
    name.autocomplete='off';
    name.placeholder='Attività conclusa';
    name.setAttribute('aria-label',name.placeholder);
    name.setAttribute('list','recoverNames');
    name.value=record?title(record):'';
    tag.setAttribute('aria-label','Tag');
    tag.add(new Option('Tag',''));
    function select(value) {
      if(!Array.from(tag.options).some(opt=>opt.value===value))tag.add(new Option(value,value));
      tag.value=value;
    }
    for(const value of SettingsService.getTagNames())tag.add(new Option(value,value));
    if(record)select(record.tag);
    const input={clock,name,tag,record,block,nextDay};
    name.oninput=()=>{
      const match=s.templates.find(t=>title(t)===name.value);
      if(match) {
        input.record={...match,activity:match.name};
        select(match.tag);
      }
    };
    remove.type='button';
    remove.setAttribute('aria-label','Rimuovi riga dalla bozza');
    remove.onclick=()=>{
      s.inputs=s.inputs.filter(r=>r!==input);
      block.remove();
      if(!rows.childElementCount)newRow(s);
      updateNight(s);
    };
    block.append(clock,name,tag,remove);
    (nextDay?nightRows:rows).append(block);
    s.inputs.push(input);
    updateNight(s);
    if(focus){clock.focus();block.scrollIntoView({block:'nearest'});}
  }
  async function openDay(day) {
    if(!account || account.uid!==auth.currentUser?.uid || !validDay(day))return;
    clearDraft();
    const s=draft={...account,day,next:TimeData.shiftDate(day,1),inputs:[],templates:SettingsService.getTemplates(),saved:[],following:[],ready:false};
    const allowNight=s.next<=today();
    $('#newNightRow').hidden=$('#previewNightRow').hidden=!allowNight;
    $('#nightTitle').textContent='Fine il '+pretty(s.next);
    date.max=copyDate.max=today();
    date.value=day;
    localRoutine(s);
    $('#recoverNames').replaceChildren(...s.templates.map(t=>new Option(t.tag,title(t))));
    $('#recoverExisting').open=$('#routine').open=false;
    edit(s);
    $('#recoverEditor').hidden=true;
    $('#backToRows').disabled=$('#recoverClose').disabled=date.disabled=false;
    $('#findRoutine').disabled=$('#copyDay').disabled=false;
    submit.disabled=true;
    status.textContent='Carico la giornata…';
    if(!dialog.open)dialog.showModal();
    try {
      const all=await loadDay(s,day,allowNight);
      if(!active(s))return;
      const existing=all.filter(r=>r.timestamp.startsWith(day));
      s.following=all.filter(r=>r.timestamp.startsWith(s.next));
      s.saved=existing;
      $('#recoverExisting').hidden=!existing.length;
      $('#recoverExisting summary').textContent=existing.length===1?'1 voce già presente':existing.length+' voci già presenti';
      $('#recoverExisting ol').replaceChildren(...existing.map(row=>line(row,'')));
      status.textContent='';
      $('#recoverEditor').hidden=false;
      s.ready=true;
      submit.disabled=false;
      newRow(s);
      $('#recoverBody').scrollTop=0;
    } catch(error) {
      if(active(s))status.textContent=fail(error)+' Riapri la giornata per ricaricarla.';
    }
  }
  function fill(s,records,label) {
    if(!active(s) || s.review || s.saving)return;
    const used=new Set(s.saved.concat(s.following).map(minuteKey));
    const slots=[s.saved,s.following].map(list=>new Set(list.map(Routines.slot).filter(Boolean)));
    const additions=records.filter(row=>{
      const key=(row.nextDay?s.next:s.day)+'T'+row.time;
      if(used.has(key) || slots[row.nextDay?1:0].has(row.slot) || Date.parse(key)>Date.now())return false;
      used.add(key);
      return true;
    });
    if(!additions.length){info.textContent='Nessuna nuova voce da aggiungere per questa data e ora.';return;}
    if(hasDraft(s) && !confirm('Sostituire le righe della bozza? Le voci già salvate restano invariate.'))return;
    s.inputs=[];
    rows.replaceChildren();
    nightRows.replaceChildren();
    if(additions.every(r=>r.nextDay))newRow(s);
    for(const row of additions)newRow(s,row);
    const skipped=records.length-additions.length;
    info.textContent=label+' Controlla orari, tag e pause.'+(skipped?' Voci già presenti o future escluse ('+skipped+').':'');
    $('#routine').open=false;
    status.textContent=info.textContent;
    rows.firstElementChild.scrollIntoView({block:'nearest'});
  }
  $('#copyDay').onclick=async()=>{
    const s=draft, day=copyDate.value;
    if(!active(s))return;
    if(!validDay(day) || day===s.day){info.textContent='Scegli un altro giorno già trascorso.';return;}
    $('#copyDay').disabled=true;
    info.textContent='Carico le voci…';
    try {
      const existing=await loadDay(s,day);
      if(!active(s) || day!==copyDate.value)return;
      const records=existing.filter(r=>!TimeData.isStart(r)).map(r=>({...r,time:time(r)}));
      fill(s,records.map(r=>({...r,slot:Routines.slot(r)})),'Copia del '+pretty(day)+'.');
    } catch(error){if(active(s))info.textContent=fail(error);}
    finally {if(active(s))$('#copyDay').disabled=false;}
  };
  $('#findRoutine').onclick=async()=>{
    const s=draft;
    if(!active(s))return;
    $('#findRoutine').disabled=true;
    info.textContent='Cerco i feriali con ingresso e uscita dal lavoro…';
    try {
      const snapshot=await s.col.orderBy('timestamp','desc').limit(1500).get();
      if(!active(s))return;
      const items=snapshot.docs.flatMap(doc=>{try{return [decode(doc)];}catch{return [];}});
      const groups=Routines.suggest(items,s.day);
      if(!groups.length) {
        info.textContent='Servono almeno 3 feriali simili con ingresso e uscita. Puoi copiare una data qui sopra.';
        return;
      }
      info.textContent='Orari mediani dalle ultime 1.500 voci al massimo. Controlla la data dell’ultimo esempio.';
      for(const group of groups) {
        const button=element('button');
        button.type='button';
        button.append(element('b',group.name+' · '+group.count+' giorni'),element('small','Ultimo '+pretty(group.last)));
        button.onclick=()=>fill(s,group.rows,'Stima su '+group.count+' giorni, ultimo '+pretty(group.last)+'.');
        choices.append(button);
      }
    } catch(error) {
      if(active(s)) {info.textContent=fail(error);$('#findRoutine').disabled=false;}
    }
  };
  function preview(s,additions) {
    const sameDay=row=>row.timestamp.startsWith(s.day);
    const ordered=s.saved.concat(additions).sort((a,b)=>a.timestamp.localeCompare(b.timestamp));
    const dayRows=ordered.filter(sameDay);
    const night=ordered.filter(row=>!sameDay(row));
    if(night.length && !dayRows.length) {
      s.inputs.find(r=>!r.nextDay)?.clock.focus();
      throw Error('Aggiungi l’ultima attività del '+shortDate(s.day)+' per indicare quando inizia la sessione.');
    }
    // Include the following endpoint whose duration changes, but never copy it into a routine.
    const following=[];
    if(night.length) {
      for(const row of s.following) {
        following.push(row);
        if(row.timestamp>night.at(-1).timestamp)break;
      }
    }
    const sessions=new Map(TimeData.activitySessions(ordered.concat(following)).map(r=>[r.end,r]));
    const list=$('#recoverPreview ol');
    list.replaceChildren();
    const render=row=>{
      const session=sessions.get(Date.parse(row.timestamp));
      const elapsed=session?duration(session.end-session.start):'0m';
      const li=line(row,(row.id?'Già presente · ':'')+elapsed);
      if(row.id)li.className='existing-row';
      if(session && session.parts[0]?.day!==session.day) {
        const parts=session.parts.map(p=>shortDate(p.day)+' · '+duration(p.end-p.start));
        const detail=element('span',time(dayRows.at(-1))+' → '+time(row)+' · '+parts.join(' + '));
        detail.className='night-split';
        li.append(detail);
      }
      list.append(li);
    };
    dayRows.forEach(render);
    if(night.length) {
      const header=element('li','Giorno dopo · '+pretty(s.next));
      header.className='night-date';
      list.append(header);
      night.concat(following).sort((a,b)=>a.timestamp.localeCompare(b.timestamp)).forEach(render);
    }
    s.model=ordered.filter(row=>!TimeData.isStart(row)).map(row=>({
      activity:row.activity,tag:row.tag,direction:row.direction,location:row.location,time:time(row),nextDay:!sameDay(row)
    }));
    s.withNight=!!night.length;
    s.label=s.withNight?shortDate(s.day)+' → '+pretty(s.next):pretty(s.day);
    status.textContent='Solo nuove voci · '+s.label;
  }
  function review(s) {
    const additions=[],used=new Set(s.saved.concat(s.following).map(minuteKey));
    for(const input of s.inputs) {
      if(blank(input))continue;
      const {clock,name,tag,record}=input;
      if(!clock.value || !name.value.trim() || !tag.value) {
        (!clock.value?clock:!name.value.trim()?name:tag).focus();
        throw Error('Completa ora, attività e tag oppure rimuovi la riga.');
      }
      const day=input.nextDay?s.next:s.day;
      const key=day+'T'+clock.value;
      if(used.has(key)){clock.focus();throw Error('C’è già una voce il '+shortDate(day)+' alle '+clock.value+'.');}
      const original=record && title(record)===name.value.trim();
      const entry=TimeData.activity({
        activity:original?record.activity:name.value,tag:tag.value,timestamp:key,
        direction:original?record.direction:null,location:original?record.location:null
      });
      const local=new Date(entry.timestamp);
      if(local.getHours()!==Number(clock.value.slice(0,2)) || local>new Date()) {
        clock.focus();throw Error('Orario futuro o inesistente per questo giorno.');
      }
      used.add(key);
      additions.push(entry);
    }
    if(!additions.length)throw Error('Aggiungi almeno un’attività conclusa.');
    if(additions.length>100)throw Error('Salva al massimo 100 nuove voci alla volta.');
    preview(s,additions);
    s.review=additions;
    $('#recoverEditor').hidden=true;
    $('#recoverPreview').hidden=$('#backToRows').hidden=false;
    $('#recoverBody').scrollTop=0;
    submit.textContent=additions.length===1?'Salva 1 voce':'Salva '+additions.length+' voci';
    submit.focus();
    if(s.withNight)$('#recoverBody').scrollTop=$('#recoverBody').scrollHeight;
  }
  async function save(s) {
    s.saving=true;
    const storeModel=remember.checked;
    remember.disabled=true;
    date.disabled=submit.disabled=$('#recoverClose').disabled=$('#backToRows').disabled=true;
    status.textContent='Salvataggio…';
    try {
      const current=await loadDay(s,s.day,s.withNight);
      if(!active(s))return;
      const changed='La giornata è cambiata. Riaprila per vedere le ultime voci.';
      const expected=s.withNight?s.saved.concat(s.following):s.saved;
      if(JSON.stringify(current)!==JSON.stringify(expected))throw Error(changed);
      const additions=s.review;
      // Concurrent retries of a day recovery use the same IDs for the same minutes.
      const reserved=new Set(current.map(r=>r.id));
      const refs=additions.map(r=>{
        let id='rec-'+r.timestamp.slice(0,16).replace(/[^0-9]/g,'');
        // A previously recovered event may have been moved to another time.
        while(reserved.has(id))id+='-m';
        return s.col.doc(id);
      });
      await db.runTransaction(async tx=>{
        const seen=await Promise.all(current.map(r=>tx.get(s.col.doc(r.id))));
        if(seen.some((doc,i)=>!doc.exists || JSON.stringify(decode(doc))!==JSON.stringify(current[i])))throw Error(changed);
        const prior=await Promise.all(refs.map(ref=>tx.get(ref)));
        if(!active(s) || prior.some(doc=>doc.exists))throw Error(changed);
        additions.forEach((row,i)=>tx.set(refs[i],row));
      });
      if(!active(s))return;
      if(storeModel)UserStorage.set('dayRoutine',s.uid,s.model);
      dialog.close();
      showToast(s.label+' · '+(additions.length===1?'1 voce salvata':additions.length+' voci salvate'));
      clearDraft();
    } finally {
      if(active(s)) {
        s.saving=false;
        remember.disabled=false;
        date.disabled=submit.disabled=$('#recoverClose').disabled=$('#backToRows').disabled=false;
      }
    }
  }
  form.onsubmit=async event=>{
    event.preventDefault();
    const s=draft;
    if(!active(s) || s.saving || !s.ready || s.day!==date.value)return;
    try {
      if(!s.review)review(s);
      else await save(s);
    } catch(error){if(active(s))status.textContent=fail(error);}
  };
  $('#newRow').onclick=()=>newRow(draft,null,true);
  $('#newNightRow').onclick=$('#previewNightRow').onclick=()=>{
    const s=draft;
    if(!active(s) || s.saving || s.next>today())return;
    if(s.review)edit(s);
    newRow(s,null,true,true);
    $('#recoverBody').scrollTop=$('#recoverBody').scrollHeight;
  };
  $('#backToRows').onclick=()=>edit(draft);
  date.onchange=()=>{
    if(!draft || date.value===draft.day)return;
    if(!validDay(date.value) || (hasDraft(draft) && !confirm('Cambiare data e scartare la bozza?')))date.value=draft.day;
    else openDay(date.value);
  };
  function close() {
    if(draft?.saving || (hasDraft(draft) && !confirm('Scartare la bozza non salvata?')))return;
    dialog.close();
    clearDraft();
  }
  $('#recoverClose').onclick=close;
  dialog.oncancel=event=>{event.preventDefault();close();};
  $('#recoverDay').onclick=()=>openDay(TimeData.shiftDate(today(),-1));
  function reset() {
    account=null;
    $('#recoverDay').disabled=true;
    dialog.close();
    clearDraft();
  }
  function start(uid) {
    account={uid,col:db.collection('users/'+uid+'/activities')};
    $('#recoverDay').disabled=false;
    const link=location.hash.match(/^#recupera(?:\/(\d{4}-\d{2}-\d{2}))?$/);
    if(link && !$('dialog[open]')) {
      history.replaceState(null,'',location.pathname+location.search);
      openDay(link[1]||TimeData.shiftDate(today(),-1));
    }
  }
  return {start,reset};
})();
