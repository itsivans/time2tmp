// Monthly summaries are computed in memory, using the same closing events as Sessions.
(function (root) {
  'use strict';
  const data = typeof module !== 'undefined' ? require('./data-model.js') : root.TimeData;
  const key = text => text.trim().toLocaleLowerCase('it-IT');
  const sleep = tag => /^(sleep|sonno)$/i.test(tag);
  const training = tag => /^(exercise|gym|palestra|allenamento|sport)$/i.test(tag);
  const weekend = day => [0,6].includes(new Date(day+'T12:00').getDay());
  const sum = (rows, get) => rows.reduce((n,row)=>n+get(row),0);
  function median(values) {
    const sorted = [...values].sort((a,b)=>a-b);
    const i = Math.floor(sorted.length/2);
    return sorted.length%2 ? sorted[i] : (sorted[i-1]+sorted[i])/2;
  }

  function monthRange(month,today) {
    const start = month+'-01';
    if (!data.validDate(start) || start>today) return null;
    const end = month===today.slice(0,7) ? today :
      data.shiftDate(data.shiftDate(start,31).slice(0,7)+'-01',-1);
    return {start,end};
  }

  function streak(days) {
    let best=0,run=0,previous;
    for (const day of days) {
      run = previous && data.shiftDate(previous,1)===day ? run+1 : 1;
      previous=day;
      if (run>best) best=run;
    }
    return best;
  }

  // A change needs actual coverage on both sides. Don't turn a gap in logging
  // into a period with zero time spent on a particular activity.
  function changeOfRoutine(days,activities,tags) {
    if (days.some(d=>!d.count)) return null;
    const covered=series=>sum(series,d=>d.minutes)>=sum(series,d=>d.span)*0.75;
    const candidates=[];
    for (const row of activities) {
      if (row.days.size<3 || row.minutes<60) continue;
      const start=row.days.values().next().value;
      const split=days.findIndex(d=>d.date===start);
      if (split<3 || days.length-split<3) continue;
      const before=days.slice(0,split), after=days.slice(split);
      if (row.days.size<after.length*0.6 || !covered(before) || !covered(after)) continue;
      // Avoid interpreting an activity already in progress at the month boundary as a new one.
      if (before.some(d=>d.activities.has(row.id))) continue;
      candidates.push({row,start,before,after});
    }
    const change=candidates.sort((a,b)=>b.row.minutes-a.row.minutes)[0];
    if (!change) return null;
    const {row,start,before,after}=change;
    const average=(series,id)=>sum(series,d=>d.tags.get(id)||0)/series.length;
    const falls=tags.filter(tag=>!row.tags.has(tag.id) && !sleep(tag.id))
      .map(tag=>({name:tag.name,from:average(before,tag.id),to:average(after,tag.id)}))
      .filter(pair=>pair.from-pair.to>=10)
      .sort((a,b)=>(b.from-b.to)-(a.from-a.to)).slice(0,2);
    const comparison=falls.length ? {
      name:falls.map(x=>x.name).join(' + '),from:sum(falls,x=>x.from),to:sum(falls,x=>x.to)
    } : null;
    return {name:row.name,minutes:row.minutes,start,run:streak(row.days),active:row.days.size,
      from:0,to:row.minutes/after.length,comparison};
  }

  function sleepComparison(days) {
    const wakes=days.filter(d=>d.wake);
    const weekdays=wakes.filter(d=>!weekend(d.date));
    const stats=(list,label)=>({label,n:list.length,
      clock:median(list.map(d=>d.wake.clock)),minutes:median(list.map(d=>d.wake.minutes))});
    const gym=weekdays.filter(d=>d.gym), rest=weekdays.filter(d=>!d.gym);
    if (gym.length>=3 && rest.length>=3) {
      return {type:'gym',left:stats(gym,'Con attività fisica'),right:stats(rest,'Senza attività fisica')};
    }
    const weekends=wakes.filter(d=>weekend(d.date));
    if (weekends.length>=3 && weekdays.length>=3) {
      return {type:'week',left:stats(weekdays,'Feriali'),right:stats(weekends,'Weekend')};
    }
    return null;
  }

  function summarize(items,start,end,now=Date.now()) {
    if (!data.validDate(start) || !data.validDate(end) || end<start || end>data.shiftDate(start,30)) {
      throw new Error('Intervallo non valido');
    }
    const dates=new Map();
    for (let date=start;date<=end;date=data.shiftDate(date,1)) {
      const span=(Date.parse(data.shiftDate(date,1)+'T00:00')-Date.parse(date+'T00:00'))/60000;
      dates.set(date,{date,span,count:0,minutes:0,tags:new Map(),activities:new Map()});
    }
    const markers=[];
    for (const item of items) {
      if (item.automatic) continue;
      let clean;
      try { clean=data.activity(item); } catch { continue; }
      if (Date.parse(clean.timestamp)<=now) markers.push({...clean,id:item.id});
    }
    markers.sort((a,b)=>a.timestamp.localeCompare(b.timestamp));
    const activities=new Map(), tags=new Map();
    function entry(index,name) {
      const id=key(name);
      if (!index.has(id)) index.set(id,{id,name,minutes:0,days:new Set(),tags:new Set()});
      return index.get(id);
    }
    for (const item of markers) {
      if (data.isStart(item)) continue;
      const day=dates.get(item.timestamp.slice(0,10));
      if (!day) continue;
      day.count++;
      if (training(item.tag)) day.gym=true;
      const row=entry(activities,item.activity);
      row.days.add(day.date);
      row.tags.add(key(item.tag));
      entry(tags,item.tag).days.add(day.date);
    }
    for (const session of data.activitySessions(markers)) {
      // Require two real endpoints, particularly on the first day after a pause.
      if (session.fromMidnight) continue;
      const close=dates.get(session.day);
      const time=new Date(session.end);
      if (close && !close.wake && sleep(session.tag) && time.getHours()<14 &&
          !/\b(nap|pisolino)\b/i.test(session.activity)) {
        close.wake={clock:time.getHours()*60+time.getMinutes(),minutes:(session.end-session.start)/60000};
      }
      for (const part of session.parts) {
        const day=dates.get(part.day);
        if (!day) continue;
        const minutes=(part.end-part.start)/60000;
        day.minutes+=minutes;
        for (const [index,daily,name] of [[activities,day.activities,session.activity],[tags,day.tags,session.tag]]) {
          const row=entry(index,name);
          row.minutes+=minutes;
          daily.set(row.id,(daily.get(row.id)||0)+minutes);
        }
      }
    }
    const days=[...dates.values()],active=days.filter(d=>d.count);
    const ranked=[...tags.values()].sort((a,b)=>b.minutes-a.minutes);
    const change=changeOfRoutine(days,activities.values(),ranked);
    const questions=[];
    if (change) questions.push({type:'activity',name:change.name});
    for (const tag of ranked) {
      if (questions.length===3) break;
      if (tag.days.size && !questions.some(q=>key(q.name)===tag.id)) {
        questions.push({type:'tag',name:tag.name});
      }
    }
    return {start,end,events:sum(days,d=>d.count),active:active.length,days,
      streak:streak(active.map(d=>d.date)),tags:ranked,change,sleep:sleepComparison(days),questions};
  }

  function focus(report,choice) {
    const field=choice.type==='tag'?'tags':'activities';
    const values=report.days.map(d=>d[field].get(key(choice.name))||0);
    return {minutes:sum(values,n=>n),days:values.filter(Boolean).length};
  }
  root.TimeWrapped={monthRange,summarize,focus};
  if (typeof module!=='undefined') module.exports=root.TimeWrapped;
})(typeof window!=='undefined'?window:globalThis);
