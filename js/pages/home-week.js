// The current account owns both the Firestore query and the device-only preferences.
const HomeWeek=(()=>{
  const card=$('#weekCard'),focus=$('#weeklyFocus'),insight=$('#dailyInsight');
  const choice=$('#focusChoice'),amount=$('#focusAmount');
  const day=()=>getLocalISODateTimeNow().slice(0,10);
  const local=(k,fallback)=>UserStorage.get(k,owner.uid,fallback);
  const active=scope=>scope && scope===owner && auth.currentUser?.uid===scope.uid;
  const fmt=m=>[m>=60?Math.floor(m/60)+'h':'',m%60||!m?m%60+'m':''].filter(Boolean).join(' ');
  const brief=name=>name.length>50?name.slice(0,49)+'…':name;
  const stamp=d=>new Date(d+'T12:00').toLocaleDateString('it-IT',{day:'numeric',month:'short'});
  let owner=null,goal=null,minutes=240,choices=[];
  function readGoal(){
    const g=local('weeklyFocus',null);
    if(!g || !['activity','tag'].includes(g.type) || typeof g.name!=='string' || !g.name.trim() ||
        g.name.length>500 || !Number.isInteger(g.minutes) || g.minutes<30 || g.minutes>10080)return null;
    return g;
  }
  function limit(value){
    minutes=Math.min(10080,Math.max(30,value));
    amount.value=fmt(minutes);
    $('#focusMinus').disabled=minutes<=30;
    $('#focusPlus').disabled=minutes>=10080;
  }
  function fillChoices(){
    const old=choices[choice.selectedIndex]||goal;
    choices=[];
    choice.replaceChildren();
    const events=owner.rows.filter(r=>!TimeData.isStart(r)&&Date.parse(r.timestamp)<=Date.now());
    for(const type of ['activity','tag']){
      const group=document.createElement('optgroup');
      group.label=type==='activity'?'Attività':'Tag';
      const names=type==='activity'?SettingsService.getTemplates().map(t=>t.name):SettingsService.getTagNames();
      names.push(...events.map(r=>r[type]));
      if(goal?.type===type)names.push(goal.name);
      const unique=new Map();
      for(const n of names)if(n)unique.set(n.trim().toLocaleLowerCase('it-IT'),n);
      for(const name of [...unique.values()].sort((a,b)=>a.localeCompare(b,'it'))){
        const index=choices.length;
        choices.push({type,name});
        group.append(new Option(brief(name)+' · '+(type==='tag'?'Tag':'Attività'),String(index)));
      }
      if(group.children.length)choice.append(group);
    }
    const idx=choices.findIndex(v=>old && v.type===old.type && v.name.toLowerCase()===old.name.toLowerCase());
    choice.selectedIndex=Math.max(0,idx);
  }
  function paintInsight(report) {
    const text=$('#insightText'),detail=$('#insightDetail'),em=document.createElement('strong');
    text.replaceChildren();
    detail.replaceChildren();
    const value=report.insight;
    const top=report.longest;
    insight.hidden=true;
    if(local('dailyInsights',true)===false || owner.cached)return;
    if(value){
      em.textContent=fmt(value.gain)+(value.group==='bad'?' in meno':' in più');
      text.append(brief(value.name)+' · ',em,' rispetto a una settimana fa.');
      for(const [label,n] of [['Questa settimana',value.current],['Precedente',value.previous]]){
        const row=document.createElement('div'),bar=document.createElement('i'),b=document.createElement('b');
        bar.style.width=100*n/Math.max(value.current,value.previous)+'%';
        b.textContent=fmt(n);
        row.append(label,bar,b);
        detail.append(row);
      }
      const note=document.createElement('small');
      note.textContent='Stesse fasce orarie su '+value.paired+(value.paired===1?' giorno confrontabile':' giorni confrontabili')+' da lunedì. Solo intervalli tra eventi, almeno 6 ore in comune per giorno.';
      detail.append(note);
    }else if(top && top.end-top.start>=60000){
      em.textContent=fmt(Math.round((top.end-top.start)/60000));
      text.append('Oggi · ',em,' di '+brief(top.activity)+'.');
      const clock=time=>new Date(time).toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit'});
      detail.textContent='La sessione produttiva più lunga di oggi, dalle '+clock(top.start)+' alle '+clock(top.end)+'.';
    }else return;
    insight.hidden=false;
  }
  function refresh(){
    if(!active(owner)||!SettingsService.getCachedSettings())return;
    focus.hidden=local('showFocus',true)===false;
    goal=readGoal();
    const today=day();
    const report=WeekSummary.summarize(owner.rows,today,Date.now(),tag=>SettingsService.getTagCategory(tag),goal);
    $('#focusPrompt').hidden=!!goal;
    $('#focusResult').hidden=!goal;
    $('#focusClear').hidden=!goal;
    const ready=owner.ready&&!owner.cached;
    if(goal){
      $('#focusName').textContent=brief(goal.name);
      $('#focusTarget').textContent=fmt(goal.minutes);
      $('#focusDone').textContent=ready?fmt(report.total):'—';
      $('#focusResult i').style.width=(ready?Math.min(100,100*report.total/goal.minutes):0)+'%';
    }
    const range=stamp(report.start)+' – '+stamp(TimeData.shiftDate(report.start,6));
    const status=!ready?(owner.cached?'Storico non disponibile. Riprova online.':'Aggiornamento…'):
      !goal?'Scegli cosa seguire ogni settimana.':report.total>=goal.minutes?'Obiettivo raggiunto!':
      'Mancano '+fmt(goal.minutes-report.total)+' entro domenica.';
    $('#focusStatus').textContent=range+' · '+status;
    $('#weekNote').textContent='Lun–dom, solo tempo tra due eventi. '+(UserStorage.trusted()?'Su questo dispositivo fino al logout.':'Solo per questa sessione.');
    paintInsight(report);
    card.hidden=focus.hidden&&insight.hidden;
  }
  function reset(){
    owner?.stop?.();
    owner=goal=null;
    choices=[];
    choice.replaceChildren();
    focus.open=insight.open=false;
    limit(240);
    card.hidden=true;
    for(const id of ['focusName','focusDone','focusTarget','focusStatus','insightText','insightDetail'])$('#'+id).replaceChildren();
    $('#focusResult i').style.width='0%';
  }
  function start(uid,onRecent){
    reset();
    const scope=owner={uid,rows:[],ready:false,cached:false};
    const col=db.collection('users/'+uid+'/activities');
    // Keep the existing recent history query live so past corrections and undo
    // update all three consumers. Expand only if 200 rows truncate this window.
    const since=TimeData.shiftDate(WeekSummary.monday(day()),-8)+'T00:00';
    function listen(full){
      const query=full?col.where('timestamp','>=',since).orderBy('timestamp','desc'):
        col.orderBy('timestamp','desc').limit(200);
      scope.stop=query.onSnapshot({includeMetadataChanges:true},snap=>{
        if(!active(scope))return;
        if(!full && snap.docs.length===200 && snap.docs.at(-1).data().timestamp>=since){
          scope.stop();
          listen(true);
          return;
        }
        const docs=snap.docs.slice(0,200);
        onRecent(docs);
        scope.rows=snap.docs.flatMap(doc=>{
          if(doc.data().timestamp<since || doc.data().automatic)return [];
          try{return [{...TimeData.activity(doc.data()),id:doc.id}];}catch{return [];}
        });
        scope.ready=true;
        scope.cached=!!snap.metadata?.fromCache;
        if(focus.open)fillChoices();
        refresh();
      },()=>{
        if(!active(scope))return;
        scope.cached=true;
        refresh();
      });
    }
    listen(false);
  }
  focus.ontoggle=()=>{
    if(!focus.open||!active(owner))return;
    insight.open=false;
    choices=[];
    limit(goal?.minutes||240);
    fillChoices();
  };
  insight.ontoggle=()=>{if(insight.open)focus.open=false;};
  $('#focusMinus').onclick=()=>limit(minutes-30);
  $('#focusPlus').onclick=()=>limit(minutes+30);
  function save(value){
    if(!active(owner))return;
    UserStorage.set('weeklyFocus',owner.uid,value);
    focus.open=false;
    refresh();
  }
  $('#focusClear').onclick=()=>save(null);
  $('#focusForm').onsubmit=e=>{
    e.preventDefault();
    const selected=choices[choice.selectedIndex];
    if(selected)save({...selected,minutes});
  };
  window.addEventListener('pageshow',refresh);
  window.addEventListener('storage',e=>{if(/:(weeklyFocus|dailyInsights|showFocus)$/.test(e.key))refresh();});
  return {start,reset,refresh};
})();
