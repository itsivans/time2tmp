const {test}=require('node:test');
const assert=require('node:assert/strict');
process.env.TZ='Europe/Rome';
const data=require('../js/data-model');
const row=(timestamp,tag='Sleep')=>({timestamp,tag,id:timestamp,activity:tag});
const minutes=r=>r.ms/60000;
const view=(items,tag,byDay,from='2026-12-13',until='2026-12-14')=>
  data.sessionRows(data.activitySessions(items),tag,from,until,byDay);

test('one night belongs to its wake date, with both pieces in the daily view',()=>{
  const items=[row('2026-12-13T00:00','Other'),row('2026-12-13T08:30'),
    row('2026-12-13T22:30','Other'),row('2026-12-14T08:00')].reverse();
  const nights=view(items,'Sleep',false);
  assert.deepEqual(nights.map(minutes),[570,510]);
  assert.equal(nights[0].day,'2026-12-14');
  assert.equal(nights[0].parts.length,2);
  assert.deepEqual(view(items,'Sleep',true).map(minutes),[480,600]);
  assert.deepEqual(view(items,'Sleep',false,'2026-12-14').map(minutes),[570]);
  assert.deepEqual(view(items,'Sleep',true,'2026-12-13','2026-12-13').map(minutes),[600]);
});

test('each closing event owns its interval and duplicates add no time',()=>{
  for (const tag of ['Gaming','Trading','Nap','Custom']) {
    const items=[row('2026-12-13T22:00','Food'),row('2026-12-14T02:00',tag),
      row('2026-12-14T02:00',tag),row('2026-12-14T02:30',tag)];
    assert.deepEqual(view(items,tag,false).map(minutes),[30,240]);
    assert.deepEqual(view(items,tag,true).map(minutes),[150,120]);
  }
});

test('a session ending exactly at midnight is credited once and fully to the previous day in Days',()=>{
  const items=[row('2026-12-13T22:20','Other'),row('2026-12-14T00:00','Trading')];
  assert.deepEqual(view(items,'Trading',false).map(minutes),[100]);
  assert.equal(view(items,'Trading',false)[0].day,'2026-12-14');
  assert.deepEqual(view(items,'Trading',true).map(r=>[r.day,minutes(r)]),[['2026-12-13',100]]);
});

test('a missing date breaks the link, and synthetic Sleep never becomes a session',()=>{
  const items=[row('2026-12-11T21:40','Work'),{...row('2026-12-13T22:00'),automatic:true},row('2026-12-14T07:10')];
  const nights=view(items,'Sleep',false);
  assert.equal(nights[0].session.fromMidnight,true);
  assert.deepEqual(nights.map(minutes),[430]);
  const asOf=Date.parse('2030-01-01T00:00');
  const summary=day=>data.summarizeDay([],day,()=> 'non',[{from:'12:00',to:'13:00'}],asOf);
  const automatic=[...summary('2026-12-13').automaticParts,...summary('2026-12-14').automaticParts];
  assert.deepEqual(automatic.map(p=>p.day),['2026-12-14','2026-12-14']);
  for (const daily of [true,false]) {
    const rows=data.sessionRows([],'Sleep','2026-12-01','2026-12-15',daily,automatic);
    assert.deepEqual(rows.map(minutes),daily?[1380]:[]);
  }
});

test('sessions and daily parts agree across DST and calendar boundaries',()=>{
  for(const [eve,next,hours] of [['2027-03-27','2027-03-28',8.5],['2027-10-30','2027-10-31',10.5],['2026-12-31','2027-01-01',9.5]]){
    const items=[row(eve+'T22:30','Work'),row(next+'T08:00')];
    const whole=view(items,'Sleep',false,eve,next);
    const daily=view(items,'Sleep',true,eve,next);
    assert.deepEqual(whole.map(minutes),[hours*60]);
    assert.deepEqual(daily.map(minutes),[hours*60-90,90]);
  }
});
