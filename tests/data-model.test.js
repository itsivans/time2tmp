const {test} = require('node:test');
const assert = require('node:assert/strict');
process.env.TZ = 'Europe/Rome';
const data = require('../js/data-model.js');
const date = '2026-12-14';
const record = (time, tag = 'Study') => ({activity:'Test', tag, timestamp:date + 'T' + time});
const category = tag => ({Study:'good', Work:'non', Sleep:'non', Waste:'bad'})[tag] || 'neutral';

test('activity validation rejects invalid dates and normalizes minute timestamps', () => {
  assert.equal(data.activity(record('08:00')).timestamp, '2026-12-14T08:00:00');
  for (const timestamp of ['<img src=x onerror=alert(1)>', '2026-02-30T12:00', '2026-12-14T24:00', '2026-00-01T12:00']) {
    assert.throws(() => data.activity({...record('08:00'), timestamp}));
  }
  assert.equal(data.validTimestamp('2024-02-29T12:00'), true);
  assert.equal(data.activity({...record('08:00'), timestamp:'2026-12-14T08:00:00Z'}).timestamp, '2026-12-14T09:00:00');
  assert.throws(() => data.activity({...record('08:00'), tag:'x'.repeat(51)}));
  assert.equal(data.activity({...record('08:00'), id:'malicious'}).id, undefined);
});

test('IN/OUT direction and location survive validation and backup', () => {
  const activity = data.activity({...record('08:00'), direction:'out', location:'casa'});
  assert.equal(activity.direction, 'out');
  assert.equal(activity.location, 'casa');
  assert.throws(() => data.activity({...activity, direction:'evil'}));
});

const open = new Date(date + 'T15:00:00').getTime();
const closed = new Date('2028-01-03T00:00:00').getTime();
const event = (timestamp, tag) => ({timestamp, tag, activity:'Event'});
const summary = (items, day = date, extra = []) => data.summarizeDay(items, day, category, extra, closed);

test('the first event closes time from midnight, then each ending tag owns its interval', () => {
  const result = data.summarizeDay([record('09:00', 'Work'), record('08:00')], date, category, [], open);
  assert.equal(result.good, 480);
  assert.equal(result.non, 60);
  assert.equal(result.coverage, 540);
  assert.equal(result.perTag.Work, 60);
  assert.equal(result.total, 540);
  assert.equal(result.automaticSleep, 0);
});

test('only completed dates get automatic Sleep, without adding stored events', () => {
  const empty = summary([]);
  assert.equal(empty.perTag.Sleep, 1440);
  assert.equal(empty.automaticSleep, 1440);
  assert.equal(empty.avail, 0);
  assert.equal(data.summarizeDay([], date, category, [], open).total, 0);
  assert.equal(data.summarizeDay([], '2026-12-15', category, [], open).total, 0);
  const items = Object.freeze([Object.freeze(record('22:20','Study'))]);
  const result = summary(items);
  assert.equal(result.automaticSleep, 100);
  assert.equal(result.perTag.Sleep, 100);
  assert.equal(result.total, 1440);
  assert.equal(result.perTag.Study, 1340);
  assert.equal(items.length, 1);
});

test('midnight splits one session across New Year without double counting or rounding', () => {
  const items = [
    event('2027-01-01T07:10', 'Sleep'),
    event('2026-12-31T22:20', 'Gaming'),
    event('2027-01-01T02:00:00', 'Trading')
  ];
  const before = summary(items, '2026-12-31');
  const after = summary(items, '2027-01-01');
  assert.equal(before.perTag.Trading, 100);
  assert.equal(before.automaticSleep, 0);
  assert.equal(after.perTag.Trading, 120);
  assert.equal(after.perTag.Sleep - after.automaticSleep, 310);
  assert.equal(before.total + after.total, 2880);
  assert.equal(data.daySegments(items,'2026-12-31',closed).at(-1).end, new Date('2027-01-01T00:00:00').getTime());
});

test('an explicit Sleep replaces evening fallback, split at local midnight', () => {
  const items = [record('23:40','Personal'), event('2026-12-15T07:10','Sleep')];
  const before = summary(items);
  const after = data.summarizeDay(items, '2026-12-15', category, [], new Date('2026-12-15T10:00').getTime());
  assert.equal(before.perTag.Sleep,20);
  assert.equal(after.perTag.Sleep,430);
  assert.equal(before.automaticSleep + after.automaticSleep,0);
  assert.equal(after.perTag.Personal,undefined);
});

test('the first event can replace a provisional Sleep after a later sync', () => {
  const items = [record('22:00', 'Work')];
  assert.equal(summary(items).automaticSleep, 120);
  items.push(event('2026-12-15T01:15', 'Nap'));
  const result = summary(items);
  assert.equal(result.automaticSleep, 0);
  assert.equal(result.perTag.Nap, 120);
  assert.equal(result.perTag.Sleep, undefined);
  assert.equal(summary(items, '2026-12-15').perTag.Nap, 75);
});

test('a later event cannot bridge an empty date, and an empty date remains Sleep', () => {
  const items = [record('21:00','Work'),event('2026-12-16T04:00','Study')];
  assert.equal(summary(items).automaticSleep,180);
  assert.equal(summary(items,'2026-12-15').automaticSleep,1440);
  assert.equal(summary(items,'2026-12-15').perTag.Study,undefined);
});

test('an exact midnight event closes yesterday, not a second interval today', () => {
  const items=[record('23:59:30','Study'),event('2026-12-15T00:00','Gaming'),event('2026-12-15T00:00:00','Other')];
  assert.equal(summary(items).perTag.Gaming,0.5);
  assert.equal(summary(items,'2026-12-15').perTag.Gaming,undefined);
  assert.equal(summary(items,'2026-12-15').automaticSleep,1440);
  assert.equal(data.daySegments([record('08:00'),record('08:00')],date,open).length,1);
});

test('overlapping extra intervals override tracked time and automatic Sleep once', () => {
  const result = summary([record('08:00','Work'),record('10:00')],date,
    [{from:'08:30',to:'09:30'}, {from:'09:00',to:'10:30'}]);
  assert.equal(result.good, 30);
  assert.equal(result.automaticSleep, 810);
  assert.equal(result.total, 1440);
  assert.equal(result.non,1410);
  assert.equal(result.avail,30);
});

test('local midnights respect Italian daylight saving time in both directions', () => {
  for (const [day,length] of [['2027-03-28',1380], ['2027-10-31',1500]]) {
    assert.equal(summary([],day).dayMinutes,length);
    assert.equal(summary([],day).automaticSleep,length);
    const items=[event(day+'T07:10','Sleep'),event(day+'T22:20','Gaming'),event(data.shiftDate(day,1)+'T02:00','Trading')];
    const result = summary(items,day);
    assert.equal(result.perTag.Sleep,430+length-1440);
    assert.equal(result.perTag.Trading,100);
    assert.equal(result.total,length);
  }
});

test('automatic Sleep never backfills dates before 14 December 2026', () => {
  const prior = '2026-12-13';
  const after = new Date('2030-01-01T00:00:00').getTime();
  const tomorrowWake = event('2026-12-14T07:10', 'Sleep');
  for (const day of ['2025-01-01', '2026-03-29', '2026-10-25', prior]) {
    const empty = data.summarizeDay([tomorrowWake], day, category, [], after);
    assert.equal(empty.total, 0);
    assert.equal(empty.automaticSleep, 0);
    assert.equal(empty.perTag.Sleep, undefined);
  }
  const last = event('2026-12-13T23:40','Personal');
  const evening = summary([last], prior);
  assert.equal(evening.automaticSleep, 0);
  assert.equal(evening.perTag.Sleep, undefined);
  const explicit = summary([last,tomorrowWake], prior);
  assert.equal(explicit.perTag.Sleep,20);
  assert.equal(explicit.automaticSleep,0);
});

test('the first eligible day is filled only after local midnight on December 15', () => {
  const end = new Date('2026-12-15T00:00:00').getTime();
  const total = (day, asOf) => data.summarizeDay([],day,category,[],asOf).automaticSleep;
  assert.equal(total('2026-12-13', end),0);
  assert.equal(total('2026-12-14', end - 1),0);
  assert.equal(total('2026-12-14', end),1440);
  assert.equal(total('2026-12-15', end),0);
});

test('hostile tags cannot pollute the aggregation object prototype', () => {
  const summary = data.summarizeDay([record('08:00'), record('09:00', '__proto__')], date, category);
  assert.equal(Object.getPrototypeOf(summary.perTag), null);
  assert.equal(summary.perTag.__proto__, 60);
  assert.equal({}.polluted, undefined);
});

test('settings reject reserved keys, injected IDs, invalid categories and excess items', () => {
  assert.throws(() => data.settings({tagMappings:JSON.parse('{"__proto__":"good"}')}));
  assert.throws(() => data.settings({templates:[{id:'"><img src=x>',name:'A',tag:'Work'}]}));
  assert.throws(() => data.settings({tags:{showDefaults:true,custom:[{name:'a',category:'evil'}]}}));
  assert.throws(() => data.settings({templates:Array(101).fill({})}));
  assert.deepEqual(data.settings({tagMappings:{}}), {tagMappings:{}});
  assert.deepEqual(data.settings({tags:{showDefaults:false,custom:[]}}).tags, {showDefaults:false,custom:[]});
});

test('complete user backups restore notes, settings, activities and local intervals', () => {
  const backup = {meta:{scope:'user:old-user'}, docs:{activities:[{id:'a',data:record('08:00')}],notes:[{id:'2026-12-11',data:{content:'Nota',updatedAt:'2026-12-11T08:00:00.000Z'}}],settings:[{id:'preferences',data:{theme:'dark'}}]},local:{extraNon:{'2026-12-11':[{from:'12:00',to:'13:00',label:'Pranzo'}]}}};
  const prepared = data.backup(JSON.parse(JSON.stringify(backup)));
  assert.equal(prepared.documents.length, 3);
  assert.equal(prepared.local.extraNon['2026-12-11'][0].label, 'Pranzo');
  assert.equal(prepared.documents[0].data.timestamp, date + 'T08:00:00');
});

test('imports reject arbitrary paths, corrupt documents and partial export error blocks', () => {
  const backup = docs => ({meta:{scope:'user:attacker-selected-uid'},docs});
  assert.throws(() => data.backup(backup({'../users/other/activities':[]})));
  assert.throws(() => data.backup(backup({activities:[{id:'a/b',data:record('08:00')}]})));
  assert.throws(() => data.backup(backup({activities:[{id:'..',data:record('08:00')}]})));
  assert.throws(() => data.backup(backup({notes:[{id:'not-a-date',data:{content:'A',updatedAt:'2026-12-11T08:00:00Z'}}]})));
  assert.throws(() => data.backup(backup({activities:{error:'permission denied'}})));
  assert.throws(() => data.backup(backup({activities:[{id:'a',data:record('08:00')},{id:'a',data:record('09:00')}]})));
  assert.throws(() => data.backup(backup({activities:[{id:'a',data:record('08:00')},{id:'b',data:{}}]})));
});

test('legacy activities can be imported without opening root collections', () => {
  const prepared = data.backup({meta:{scope:'legacy'},docs:{activities:[{id:'a',data:record('08:00')}],entries:[],tags:[]}});
  assert.equal(prepared.documents[0].collection, 'activities');
  assert.equal(data.backup({legacy:{activities:[]}}, 'legacy').documents.length, 0);
});
