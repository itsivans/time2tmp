/* One optional visual hint. No writes, remote calls or changes to button order. */
const QuickHints=(()=>{
  const section=$('#templatesSection');
  const normal=value=>String(value||'').trim().toLowerCase().replace(/\s+/g,' ');
  const weekend=day=>[0,6].includes(new Date(day+'T12:00').getDay());
  const minute=stamp=>Number(stamp.slice(11,13))*60+Number(stamp.slice(14,16));
  let uid=null, historyRows=[], currentDay=null, currentRows=[];
  let highlighted=null, previousId=null;

  function identity(item) {
    // Older buttons encode IN/OUT in their label. Other places keep both directions distinct.
    const slot=Routines.slot(item);
    if(slot)return 'slot:'+slot;
    return JSON.stringify([normal(item.activity||item.name),item.direction||'',normal(item.location),normal(item.tag)]);
  }
  function event(row) {
    if(!row || TimeData.isStart(row))return null;
    const day=row.timestamp.slice(0,10);
    return {day,weekend:weekend(day),minute:minute(row.timestamp),stamp:row.timestamp,key:identity(row)};
  }
  function predict(rows,last,templates) {
    if(!last)return null;
    const matches=[];
    // Only the immediate successor counts. Keep unmatched activities in the
    // denominator so a missing button never promotes a less likely alternative.
    for(let i=0;i+1<rows.length;i++) {
      const first=rows[i],next=rows[i+1];
      if(!first || !next || first.day!==next.day || first.day>=last.day ||
         first.stamp>=next.stamp || first.weekend!==last.weekend ||
         first.key!==last.key || Math.abs(first.minute-last.minute)>90)continue;
      if(rows[i-1]?.stamp===first.stamp || rows[i+2]?.stamp===next.stamp)continue;
      matches.push(next.key);
    }
    const count=matches.length;
    if(count<5)return null;
    const scores=new Map();
    let total=0;
    for(const [index,key] of matches.entries()) {
      // Linear recency weighting: the newest example counts twice as much as the oldest.
      const weight=count-1+index;
      total+=weight;
      scores.set(key,(scores.get(key)||0)+weight);
    }
    const winner=[...scores].find(([,weight])=>weight*10>=total*7);
    if(!winner)return null;
    const eligible=templates.filter(t=>identity(t)===winner[0]);
    return eligible.length===1?eligible[0].id:null;
  }

  function paint(id) {
    const chip=id?Array.from(section.querySelectorAll('.template-chip')).find(b=>b.dataset.id===id):null;
    if(chip===highlighted)return;
    if(highlighted) {
      const {dataset}=highlighted;
      highlighted.classList.remove('suggested','hint-arrival');
      highlighted.setAttribute('aria-label',dataset.hintLabel);
      highlighted.title=dataset.hintTitle;
      delete dataset.hintLabel;
      delete dataset.hintTitle;
    }
    highlighted=chip||null;
    if(chip) {
      const label=chip.getAttribute('aria-label');
      chip.dataset.hintLabel=label;
      chip.dataset.hintTitle=chip.title;
      chip.setAttribute('aria-label',label+' · Suggerito');
      chip.title='Suggerito dalle tue abitudini · '+chip.title;
      chip.classList.add('suggested');
      if(previousId!==id)chip.classList.add('hint-arrival');
    }
    previousId=highlighted?id:null;
  }
  function refresh() {
    if(!uid || auth.currentUser?.uid!==uid || !currentRows.length ||
       !SettingsService.getCachedSettings() || UserStorage.get('quickHints',uid,true)===false)return paint(null);
    const now=getLocalISODateTimeNow();
    if(currentDay!==now.slice(0,10))return paint(null);
    const instant=Date.now();
    const index=currentRows.findLastIndex(row=>Date.parse(row.timestamp)<=instant);
    if(index<0 || index>0 && currentRows[index-1].timestamp===currentRows[index].timestamp)return paint(null);
    const last=event(currentRows[index]);
    paint(predict(historyRows,last,SettingsService.getTemplates()));
  }
  function reset(nextUid) {
    paint(null);
    uid=nextUid;
    historyRows=[];
    currentRows=[];
    currentDay=null;
  }
  function history(owner,docs) {
    if(!uid || owner!==uid || owner!==auth.currentUser?.uid)return;
    const today=getLocalISODateTimeNow().slice(0,10);
    historyRows=docs.slice().reverse().map(doc=>{
      try {return event({...TimeData.activity(doc.data()),id:doc.id});}
      catch {return null;}
    }).filter(row=>!row || row.day<today);
    refresh();
  }
  function today(owner,day,rows) {
    if(!uid || owner!==uid || owner!==auth.currentUser?.uid)return;
    if(currentDay && day>currentDay)historyRows=historyRows.concat(currentRows.map(event)).slice(-200);
    currentDay=day;
    currentRows=rows;
    refresh();
  }
  window.addEventListener('pageshow',refresh);
  window.addEventListener('storage',e=>{if(e.key?.endsWith(':quickHints'))refresh();});
  return {reset,history,today,refresh};
})();
