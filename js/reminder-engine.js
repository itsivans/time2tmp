// All decisions use local civil time. Nothing in this module writes to Firestore.
(function(root) {
  'use strict';
  const data=typeof module==='object'?require('./data-model.js'):root.TimeData;
  const pad=n=>String(n).padStart(2,'0');
  const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  const hm=n=>pad(Math.floor(n/60))+':'+pad(n%60);
  const minute=stamp=>Number(stamp.slice(11,13))*60+Number(stamp.slice(14,16));
  const key=s=>String(s||'').trim().toLowerCase();
  const at=(day,m)=>Date.parse(day+'T'+hm(m));
  const defaults={enabled:false,work:true,evening:true,month:true,private:true};
  function preferences(input) {
    const prefs={...defaults};
    for (const k in prefs) if(typeof input?.[k]==='boolean') prefs[k]=input[k];
    return prefs;
  }
  function officePairs(pairs) {
    return pairs.filter(p=>key(p.out.tag)==='work' || /^(ufficio|office|work|lavoro)$/.test(key(p.out.location)));
  }
  function workMarker(name) {
    if(/^(at work|i w|in ufficio|in work)$/.test(key(name)))return 'in';
    if(/^(left work|o w|out ufficio|out work)$/.test(key(name)))return 'out';
    return null;
  }
  function workPairs({pairs,unpaired}) {
    const offices=officePairs(pairs);
    if(offices.length) return offices;
    // Older buttons store the direction in their label. Leave them intact.
    const find=dir=>unpaired.find(t=>!t.direction && workMarker(t.name)===dir);
    const entry=find('in'), exit=find('out');
    return entry && exit ? [{legacy:true,in:{...entry,location:'ufficio'},out:{...exit,location:'ufficio'}}] : [];
  }
  function direction(row,pair) {
    if(row.direction) return key(row.location)===key(pair.in.location)?row.direction:null;
    if(pair.legacy || /^(ufficio|office|work|lavoro)$/.test(key(pair.in.location))) {
      const marker=workMarker(row.activity);
      if(marker)return marker;
    }
    for (const dir of ['in','out']) {
      if (key(row.activity)===key(pair[dir].name) && key(row.tag)===key(pair[dir].tag) &&
          key(pair[dir].name)!==key(pair[dir==='in'?'out':'in'].name)) return dir;
    }
    return null;
  }
  function closingTime(rows,pair,day) {
    const samples=new Map();
    const lower=data.shiftDate(day,-35);
    for(const row of rows) {
      const date=row.timestamp.slice(0,10);
      if(date>=lower && date<day && direction(row,pair)==='out') samples.set(date,minute(row.timestamp));
    }
    const values=[...samples.values()].slice(-15).sort((a,b)=>a-b);
    const i=Math.floor(values.length/2);
    return values.length<3?1050:Math.round((values[i]+values[Math.floor((values.length-1)/2)])/2);
  }
  function plan({items,pairs,bedtime,now=Date.now(),monthWithEvents}) {
    const today=ymd(new Date(now)), jobs=[];
    const rows=items.filter(r=>!data.isStart(r)&&data.validTimestamp(r.timestamp)&&Date.parse(r.timestamp)<=now)
      .sort((a,b)=>a.timestamp.localeCompare(b.timestamp));
    const current=rows.filter(r=>r.timestamp.startsWith(today));
    for(const pair of officePairs(pairs)) {
      const marker=current.findLast(r=>direction(r,pair));
      if(!marker || direction(marker,pair)!=='in') continue;
      const start=Math.max(closingTime(rows,pair,today),minute(marker.timestamp)+60);
      if(start>=1440) continue;
      const due=at(today,start);
      jobs.push({kind:'work',key:'work-'+today,due,until:Math.min(due+90*60000,at(data.shiftDate(today,1),0)),
        entry:marker.timestamp,pairId:pair.out.id,place:pair.out.location});
    }
    const target=typeof bedtime==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(bedtime)?bedtime:'23:00';
    const [hour,min]=target.split(':').map(Number);
    const last=rows.at(-1);
    for(const day of [today,data.shiftDate(today,1)]) {
      const due=at(day,hour*60+min)-30*60000;
      if(last && Date.parse(last.timestamp)<=due-60*60000 && Date.parse(last.timestamp)>=due-24*3600000 &&
          ymd(new Date(due))===today && !(key(last.tag)==='sleep' && minute(last.timestamp)>900)) {
        jobs.push({kind:'evening',key:'evening-'+day,due,until:due+30*60000,entry:last.timestamp});
      }
    }
    const month=data.shiftDate(today.slice(0,7)+'-01',-1).slice(0,7);
    if(monthWithEvents===month && Number(today.slice(8))<=7){
      jobs.push({kind:'month',key:'month-'+month,month,due:at(today,540),until:at(today,1200)});
    }
    return jobs;
  }
  function due(jobs,prefs,history,now=Date.now()) {
    if(!prefs.enabled || (history.day===ymd(new Date(now)) && history.count>=2)) return [];
    return jobs.filter(j=>prefs[j.kind] && now<j.until && history.sent?.[j.key]!==true)
      .map(j=>({...j,due:Math.max(j.due,Number(history.sent?.[j.key])||0)}))
      .filter(j=>j.due<=now).sort((a,b)=>b.due-a.due);
  }
  function message(job,discreet) {
    if(discreet) return {title:'Un promemoria per te',body:'Apri Tempus per vedere i dettagli.',action:'Apri Tempus'};
    if(job.kind==='work') return {title:'Hai finito di lavorare?',body:'Ingresso alle '+job.entry.slice(11,16)+'. Vuoi registrare l’uscita?',action:'OUT '+job.place.charAt(0).toUpperCase()+job.place.slice(1)};
    if(job.kind==='evening') return {title:'Ti manca l’ultimo pezzo?',body:'Ultima attività alle '+job.entry.slice(11,16)+'. Hai finito altro prima di dormire?',action:'Completa'};
    const month=new Date(job.month+'-01T12:00').toLocaleDateString('it-IT',{month:'long'});
    return {title:'Il tuo '+month+' è pronto',body:'Rivivi il mese con Tempus Wrapped.',action:'Apri Wrapped'};
  }
  const api={preferences,ymd,plan,due,message,officePairs,workPairs,workMarker};
  if(typeof module==='object') module.exports=api;
  else root.TimeReminders=api;
})(typeof window==='undefined'?globalThis:window);
