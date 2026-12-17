process.env.TZ='Europe/Rome';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {summarize}=require('../js/week-summary');
const at=(timestamp,activity='Start',tag='non')=>({timestamp,activity,tag});
const report=(items,goal={type:'activity',name:'Cinese'},day='2026-12-17')=>
  summarize(items,day,Date.parse(day+'T21:15'),tag=>tag,goal);

test('Monday splits Sunday sessions, ignores unbounded first entries, synthetic sleep and future events',()=>{
  const data=[
    at('2026-12-13T23:00'),at('2026-12-14T01:10','cinese','good'),
    at('2026-12-16T08:00','Cinese','good'),at('2026-12-16T08:30','Grammatica','good'),
    {...at('2026-12-16T08:40','Cinese','good'),automatic:true},
    at('2026-12-17T22:00','Cinese','good')
  ];
  assert.equal(report(data).start,'2026-12-14');
  assert.equal(report(data).total,70);
  assert.equal(report(data,{type:'tag',name:'good'}).total,100);
  assert.equal(report(data).insight,null);
});

test('Compare matching weekday coverage, ignoring unmatched evenings and incomplete days',()=>{
  const markers=[
    at('2026-12-10T07:00'),at('2026-12-10T08:20','Scroll','bad'),at('2026-12-10T16:00'),
    at('2026-12-10T18:00','Scroll','bad'),at('2026-12-17T07:00'),at('2026-12-17T07:30','Scroll','bad'),at('2026-12-17T16:00')
  ];
  assert.deepEqual(report(markers).insight,{group:'bad',name:'Scroll',gain:50,previous:80,current:30,paired:1});
  assert.equal(report(markers.slice(0,-1)).insight,null);
  assert.equal(report(markers.slice(4)).insight,null);
});

test('Spring clock change uses elapsed minutes and skips uneven comparison windows',()=>{
  const rows=[at('2026-03-22T00:00'),at('2026-03-22T12:00','Cinese','good'),
    at('2026-03-29T00:00'),at('2026-03-29T12:00','Cinese','good')];
  const r=report(rows,undefined,'2026-03-29');
  assert.equal(r.total,660);
  assert.equal(r.insight,null);
});
