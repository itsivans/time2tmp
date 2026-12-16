// Suggest endpoints from comparable weekdays. Never infer a duration or save a template.
const Routines = (() => {
  const aliases = new Map([
    ['wake','wake'], ['sveglia','wake'], ['left home','leave'], ['o h','leave'], ['out casa','leave'],
    ['home','home'], ['back home','home'], ['b home','home'], ['i h','home'], ['in casa','home'],
    ['i gym','gym'], ['in palestra','gym'], ['o gym','gymEnd'], ['out palestra','gymEnd']
  ]);
  const key=s=>String(s||'').toLowerCase().trim().replace(/\s+/g,' ');
  function slot(row) {
    const name=key(row.activity || row.name);
    if(row.direction) {
      const place=key(row.location || name);
      if(/^(casa|home)$/.test(place))return row.direction==='in'?'home':'leave';
      if(/^(palestra|gym)$/.test(place))return row.direction==='in'?'gym':'gymEnd';
      if(/^(ufficio|office|work|lavoro)$/.test(place))return row.direction;
    }
    if(/^(palestra|gym)$/.test(name) && /^(exercise|gym)$/.test(key(row.tag)))return 'gymEnd';
    return aliases.get(name) || TimeReminders.workMarker(name);
  }
  function sample(rows) {
    const first=(name,min,max='24:00')=>rows.find(r=>r.slot===name && r.time>=min && r.time<max);
    const entry=first('in','05:00','12:00');
    const exit=rows.findLast(r=>r.slot==='out' && r.time>='15:00' && r.time<'23:00');
    if(!entry || !exit) return;
    return {
      wake:first('wake','04:00','12:00'),leave:first('leave','05:00','12:00'),
      gym:first('gym','04:00','12:00'),gymEnd:first('gymEnd','04:00','12:00'),
      in:entry,out:exit,home:first('home',exit.time)
    };
  }
  function typical(rows) {
    const values=rows.map(r=>Number(r.time.slice(0,2))*60+Number(r.time.slice(3))).sort((a,b)=>a-b);
    const mid=Math.floor(values.length/2);
    const minutes=Math.round((values[mid]+values[Math.floor((values.length-1)/2)])/2);
    const time=String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
    // Keep an actual combination of name, tag and direction used by this account.
    const counts=new Map();
    const signature=r=>JSON.stringify([r.activity,r.tag,r.direction,r.location]);
    for(const row of rows)counts.set(signature(row),(counts.get(signature(row))||0)+1);
    const peak=Math.max(...counts.values());
    const most=rows.findLast(r=>counts.get(signature(r))===peak);
    return {...most,time};
  }
  function suggest(items,target) {
    const dates=new Map();
    for(const row of items.slice().sort((a,b)=>a.timestamp.localeCompare(b.timestamp))) {
      const date=row.timestamp.slice(0,10), weekday=new Date(date+'T12:00').getDay();
      if(date===target || !weekday || weekday===6 || TimeData.isStart(row))continue;
      if(!dates.has(date))dates.set(date,[]);
      dates.get(date).push({...row,slot:slot(row),time:row.timestamp.slice(11,16)});
    }
    const groups=[[],[]];
    for(const [date,rows] of dates) {
      const day=sample(rows);
      if(day)groups[day.gym || day.gymEnd?1:0].push({...day,date});
    }
    return groups.flatMap((days,i)=>{
      if(days.length<3)return [];
      const rows=[];
      for(const field of ['wake','leave','gym','gymEnd','in','out','home']) {
        const samples=days.map(day=>day[field]).filter(Boolean);
        if(samples.length < Math.max(3,days.length*0.6))continue;
        const row=typical(samples);
        if(!rows.length || row.time>rows.at(-1).time)rows.push(row);
      }
      return [{name:i?'Con palestra':'Ufficio',count:days.length,last:days.at(-1).date,rows}];
    });
  }
  return {suggest,slot};
})();
