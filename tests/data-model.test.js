const {test} = require('node:test');
const assert = require('node:assert/strict');
process.env.TZ = 'Europe/Rome';
const data = require('../js/data-model.js');
const record = (time, tag = 'Study') => ({activity:'Test', tag, timestamp:'2026-12-11T' + time});
const category = tag => ({Study:'good', Work:'non', Waste:'bad'})[tag] || 'neutral';

test('activity validation rejects invalid dates and normalizes minute timestamps', () => {
  assert.equal(data.activity(record('08:00')).timestamp, '2026-12-11T08:00:00');
  for (const timestamp of ['<img src=x onerror=alert(1)>', '2026-02-30T12:00', '2026-12-11T24:00', '2026-00-01T12:00']) {
    assert.throws(() => data.activity({...record('08:00'), timestamp}));
  }
  assert.equal(data.validTimestamp('2024-02-29T12:00'), true);
  assert.equal(data.activity({...record('08:00'), timestamp:'2026-12-11T08:00:00Z'}).timestamp, '2026-12-11T09:00:00');
  assert.throws(() => data.activity({...record('08:00'), tag:'x'.repeat(51)}));
  assert.equal(data.activity({...record('08:00'), id:'malicious'}).id, undefined);
});

test('IN/OUT direction and location survive validation and backup', () => {
  const activity = data.activity({...record('08:00'), direction:'out', location:'casa'});
  assert.equal(activity.direction, 'out');
  assert.equal(activity.location, 'casa');
  assert.throws(() => data.activity({...activity, direction:'evil'}));
});

test('both views preserve the historical tag convention: the ending record owns the interval', () => {
  const summary = data.summarizeDay([record('08:00'), record('09:00', 'Work')], '2026-12-11', category);
  assert.equal(summary.good, 0);
  assert.equal(summary.non, 60);
  assert.equal(summary.coverage, 60);
  assert.equal(summary.perTag.Work, 60);
  assert.equal(summary.total, 60);
});

test('missing markers never manufacture a full day of sleep', () => {
  assert.equal(data.summarizeDay([], '2026-12-11', category).total, 0);
  assert.equal(data.summarizeDay([record('08:00')], '2026-12-11', category).total, 0);
  assert.equal(data.summarizeDay([record('08:00'), record('08:00')], '2026-12-11', category).total, 0);
});

test('overlapping extra intervals are merged and override tracked time once', () => {
  const summary = data.summarizeDay([record('08:00'), record('10:00')], '2026-12-11', category,
    [{from:'08:30',to:'09:30'}, {from:'09:00',to:'10:00'}]);
  assert.equal(summary.non, 90);
  assert.equal(summary.good, 30);
  assert.equal(summary.total, 120);
  assert.equal(summary.avail, 1350);
});

test('day length respects Italian daylight saving time', () => {
  assert.equal(data.summarizeDay([], '2026-03-29', category).dayMinutes, 1380);
  assert.equal(data.summarizeDay([], '2026-10-25', category).dayMinutes, 1500);
});

test('hostile tags cannot pollute the aggregation object prototype', () => {
  const summary = data.summarizeDay([record('08:00'), record('09:00', '__proto__')], '2026-12-11', category);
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
  assert.equal(prepared.documents[0].data.timestamp, '2026-12-11T08:00:00');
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
