const {test}=require('node:test');
const assert=require('node:assert/strict');
process.env.TZ='Europe/Rome';
const {monthRange,summarize,focus}=require('../js/wrapped.js');
const event=(timestamp,activity='Pausa',tag='Altro')=>({timestamp,activity,tag});
const two=n=>String(n).padStart(2,'0');

test('calendar months include leap days and stop at today',()=>{
  const today='2026-03-26';
  assert.deepEqual(monthRange('2024-02',today),{start:'2024-02-01',end:'2024-02-29'});
  assert.equal(monthRange('2025-12',today).end,'2025-12-31');
  assert.equal(monthRange('2026-03',today).end,today);
  assert.equal(monthRange('2026-04',today),null);
  assert.equal(monthRange('2025-13',today),null);
  assert.throws(()=>summarize([],'2026-01-01','2026-02-01'));
});

test('only signed intervals count, clipped to month boundaries and split at midnight',()=>{
  const records=[event('2025-04-30T22:30'),event('2025-05-01T07:00','Sveglia','Sleep'),
    event('2025-05-31T23:15'),event('2025-06-01T01:15','Lezione','Lingua')];
  const r=summarize(records,'2025-05-01','2025-05-31');
  assert.equal(r.events,2);
  assert.equal(r.days[0].wake.minutes,510);
  assert.equal(r.days[0].minutes,420);
  assert.equal(r.days[30].minutes,45);
  assert.deepEqual(focus(r,{name:'lezione',type:'activity'}),{minutes:45,days:1});
  assert.deepEqual(focus(r,{name:'LINGUA',type:'tag'}),{minutes:45,days:1});
  assert.equal(r.streak,1);
  assert.equal(r.change,null);
});

test('no sleep from empty days, first event after a gap, future, malformed or automatic markers',()=>{
  const input=[event('2026-12-13T23:00'),event('2026-12-16T08:30','Wake','Sleep'),
    {...event('2026-12-15T00:00','Wake','Sleep'),automatic:true},
    event('2026-12-16T25:30'),event('2026-12-16T13:00')];
  const r=summarize(input,'2026-12-14','2026-12-16',Date.parse('2026-12-16T12:00'));
  assert.equal(r.events,1);
  assert.equal(r.active,1);
  assert.equal(r.tags[0].minutes,0);
  assert.equal(r.sleep,null);
  assert.equal(r.days[2].wake,undefined);
  assert.equal(r.questions.length,1);
  assert.equal(summarize([],'2026-12-14','2026-12-15').events,0);
});

test('duration across spring and autumn transitions uses elapsed minutes',()=>{
  for (const [d,hours] of [['2025-03-30',3],['2025-10-26',5]]) {
    const r=summarize([event(d+'T04:00','Sveglia','Sonno'),event(d+'T00:00')],d,d);
    assert.equal(r.days[0].minutes,hours*60);
    assert.equal(r.days[0].wake.clock,240);
  }
});

test('a recurring new activity compares periods with good coverage, never a tracking gap',()=>{
  const records=[];
  for(let i=1;i<=11;i++){
    const day='2025-04-'+two(i)+'T';
    records.push(event(day+'00:00'),event(day+'08:00','Mattina','Sonno'));
    if(i<5) records.push(event(day+'11:00','Film','Cinema'),event(day+'12:00','Pausa','Relax'));
    else records.push(event(day+'12:00','Violino','Musica'));
  }
  const r=summarize(records,'2025-04-01','2025-04-10');
  assert.equal(r.change.name,'Violino');
  assert.equal(r.change.run,6);
  assert.equal(r.change.to,240);
  assert.equal(r.change.comparison.from,240);
  assert.equal(r.change.comparison.to,0);
  assert.equal(r.questions.length,3);
  assert.deepEqual(focus(r,r.questions[0]),{minutes:1440,days:6});
  assert.equal(summarize(records.filter(e=>!e.timestamp.startsWith('2025-04-03')),'2025-04-01','2025-04-10').change,null);
  assert.equal(summarize(records.filter(e=>e.timestamp.slice(11)>'08:00'),'2025-04-01','2025-04-10').change,null);
});

test('wake medians use weekdays with comparable groups, excluding naps',()=>{
  const items=[];
  for(let i=3;i<=14;i++){
    const day='2025-03-'+two(i)+'T',gym=i%2===0;
    items.push(event(day+'00:00'),event(day+'00:10','Nap','Sleep'),
      event(day+(gym?'07:10':'08:10'),'Sveglia','Sleep'),event(day+'10:00','Attività',gym?'Sport':'Altro'));
  }
  const r=summarize(items,'2025-03-03','2025-03-14');
  assert.equal(r.sleep.type,'gym');
  assert.equal(r.sleep.left.n,5);
  assert.equal(r.sleep.left.minutes,420);
  assert.equal(r.sleep.right.clock,490);
  assert.equal(summarize(items,'2025-03-03','2025-03-06').sleep,null);
});
