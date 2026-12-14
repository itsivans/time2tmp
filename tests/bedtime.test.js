const {test} = require('node:test');
const assert = require('node:assert/strict');
process.env.TZ = 'Europe/Rome';
const data = require('../js/data-model');
const at = (time, goal, wake) => data.timeRemaining(new Date('2026-12-14T'+time),goal,wake && Date.parse(wake));

test('bedtime is optional, validated and retained by backup', () => {
  for (const bedtime of ['3:99','24:00',23,false,{},'']) {
    assert.throws(()=>data.settings({bedtime}));
  }
  assert.deepEqual(data.settings({bedtime:null}),{bedtime:null});
  const settings=[{id:'preferences',data:{bedtime:'23:00'}}];
  const result=data.backup({meta:{scope:'user:a'},docs:{settings}});
  assert.equal(result.documents[0].data.bedtime,'23:00');
  assert.equal(at('17:00',null).minutes,420);
  assert.equal(at('17:00','23:00').minutes,360);
  assert.equal(at('17:00','00:00').minutes,420);
  assert.equal(at('17:00','01:30').minutes,510);
});

test('bedtime overrun carries through midnight until Wake or 06:00', () => {
  assert.equal(at('23:00','23:00').minutes,0);
  assert.equal(at('23:20','23:00').late,true);
  assert.equal(at('00:30','23:00').minutes,90);
  assert.equal(at('00:30','23:00').late,true);
  assert.equal(at('00:30','23:00','2026-12-14T00:15').minutes,1350);
  assert.equal(at('00:30','23:00','2026-12-14T02:00').late,true);
  assert.equal(at('06:00','23:00').minutes,1020);
  assert.equal(at('00:30','01:00').minutes,30);
  assert.equal(at('01:30','01:00').late,true);
});

test('countdown uses local time, including Italian DST changes', () => {
  for (const [day,n] of [['2027-03-28',2],['2027-10-31',4]]) {
    assert.equal(data.timeRemaining(new Date(day+'T01:00'),'04:00').minutes,n*60);
    assert.equal(data.timeRemaining(new Date(day+'T01:00'),'23:00').minutes,120);
  }
  assert.equal(data.timeRemaining(new Date('2026-12-31T23:59'),'00:30').minutes,31);
});
