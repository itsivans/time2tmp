// A week starts on local Monday. Only intervals closed by two markers count.
(function(root) {
  'use strict';
  const data=typeof module==='undefined'?root.TimeData:require('./data-model.js');
  const key=name=>name.trim().toLocaleLowerCase('it-IT');
  function monday(day) {
    return data.shiftDate(day,-((new Date(day+'T12:00').getDay()+6)%7));
  }
  function summarize(items,day,now,category,goal) {
    const start=monday(day), prior=data.shiftDate(start,-7);
    const sessions=data.activitySessions(items.filter(row=>Date.parse(row.timestamp)<=now && !row.automatic));
    const days=new Map();
    for(const session of sessions) {
      if(session.fromMidnight)continue;
      for(const part of session.parts) {
        if(part.day<prior || part.day>day || part.end<=part.start)continue;
        if(!days.has(part.day))days.set(part.day,[]);
        days.get(part.day).push({...part,activity:session.activity,tag:session.tag});
      }
    }
    const current=[],previous=[];
    let total=0,active=0,paired=0;
    const matches=part=>goal && key(part[goal.type])===key(goal.name);
    for(let d=start;d<=day;d=data.shiftDate(d,1)) {
      const parts=days.get(d)||[];
      const minutes=parts.filter(matches).reduce((sum,p)=>sum+(p.end-p.start)/60000,0);
      total+=minutes;
      if(minutes)active++;
      const other=data.shiftDate(d,-7),old=days.get(other)||[];
      if(!parts.length || !old.length)continue;
      // Use the same covered local hours, never equate a gap with zero activity.
      const midnight=date=>Date.parse(date+'T00:00');
      const normal=date=>midnight(data.shiftDate(date,1))-midnight(date)===86400000;
      if(!normal(d)||!normal(other))continue;
      const offset=midnight(d)-midnight(other);
      const from=Math.max(parts[0].start,old[0].start+offset);
      const to=Math.min(parts.at(-1).end,old.at(-1).end+offset);
      if(to-from<6*3600000)continue;
      const clip=(list,a,b)=>list.flatMap(p=>{
        const ms=Math.min(b,p.end)-Math.max(a,p.start);
        return ms>0?[{...p,ms}]:[];
      });
      const a=clip(parts,from,to), b=clip(old,from-offset,to-offset);
      const covered=list=>list.reduce((sum,p)=>sum+p.ms,0);
      if(covered(a)!==to-from || covered(b)!==to-from)continue;
      current.push(...a);
      previous.push(...b);
      paired++;
    }
    const pairs=new Map();
    for(const [field,list] of [['current',current],['previous',previous]]) {
      for(const part of list) {
        const group=category(part.tag);
        if(!['good','bad'].includes(group))continue;
        const id=JSON.stringify([group,key(part.activity)]);
        if(!pairs.has(id))pairs.set(id,{name:part.activity,group,current:0,previous:0});
        pairs.get(id)[field]+=part.ms;
      }
    }
    let insight=null;
    for(const pair of pairs.values()) {
      const a=Math.round(pair.current/60000),b=Math.round(pair.previous/60000);
      const gain=pair.group==='bad'?b-a:a-b;
      if(gain>=10 && (!insight || gain>insight.gain)) {
        insight={name:pair.name,group:pair.group,current:a,previous:b,gain,paired};
      }
    }
    const today=days.get(day)||[];
    const longest=today.filter(p=>category(p.tag)==='good')
      .sort((a,b)=>(b.end-b.start)-(a.end-a.start))[0];
    return {start,total:Math.round(total),active,insight,longest};
  }
  const api={monday,summarize};
  if(typeof module!=='undefined')module.exports=api;
  else root.WeekSummary=api;
})(typeof window==='undefined'?globalThis:window);
