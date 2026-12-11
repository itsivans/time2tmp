const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const TimeData = require('../js/data-model.js');
function storage() {
  const values = new Map();
  return {get length(){return values.size;},key:i=>[...values.keys()][i],getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
}
function context() {
  const ctx = {TimeData, TextEncoder, console, localStorage:storage(), sessionStorage:storage()};
  vm.createContext(ctx);
  return ctx;
}
function run(ctx, file) { vm.runInContext(fs.readFileSync(require.resolve('../' + file),'utf8'), ctx); }
function database(initial = {}) {
  const records = new Map(Object.entries(initial));
  const refs = [];
  const db = {collection(name) {
    return {doc(uid) { return {collection(collection) {
      assert.equal(name, 'users');
      return {doc(id) {const path=`users/${uid}/${collection}/${id}`;refs.push(path);return{path};}};
    }}; }};
  },async runTransaction(fn) {
    const pending = [];
    const result = await fn({get:async ref=>({exists:records.has(ref.path)}),set:(ref,data)=>pending.push([ref.path,data])});
    for (const [path,data] of pending) records.set(path,data);
    return result;
  }};
  return {db, records, refs};
}

test('user storage never shows one account’s cached record to another', () => {
  const ctx = context();
  ctx.localStorage.setItem('tt_last_rec', JSON.stringify({activity:'Private old record'}));
  run(ctx,'js/user-storage.js');
  ctx.UserStorage.set('last_record','A',{activity:'Private A'});
  assert.equal(ctx.UserStorage.get('last_record','B'), null);
  assert.equal(ctx.UserStorage.get('last_record','A').activity, 'Private A');
  assert.equal(ctx.localStorage.getItem('tt_last_rec'), null);
  assert.equal(ctx.localStorage.length, 0);
  ctx.UserStorage.clear('A');
  assert.equal(ctx.UserStorage.get('last_record','A'), null);
});

test('trusted device cache is explicit and logout preserves only local user data', () => {
  const ctx=context();ctx.localStorage.setItem('tt_trusted_device','true');run(ctx,'js/user-storage.js');
  ctx.UserStorage.set('last_record','A',{activity:'A'});
  ctx.UserStorage.set('extra_non','A',{'2026-12-11':[]});
  ctx.UserStorage.clear('A');
  assert.equal(ctx.UserStorage.get('last_record','A'),null);
  assert.ok(ctx.UserStorage.get('extra_non','A'));
});

test('storage-denied browsers retain an isolated memory fallback', () => {
  const ctx=context();ctx.localStorage=ctx.sessionStorage={getItem(){throw Error('denied');},setItem(){throw Error('denied');}};
  run(ctx,'js/user-storage.js');ctx.UserStorage.set('nickname','A','Nick');
  assert.equal(ctx.UserStorage.get('nickname','A'),'Nick');
  assert.equal(ctx.UserStorage.get('nickname','B'),null);
});

test('import always targets the authenticated UID and keeps existing documents by default', async () => {
  const ctx=context();run(ctx,'js/backup-service.js');
  const {db,records,refs}=database({'users/current/activities/a':{activity:'Existing'}});
  const prepared=TimeData.backup({meta:{scope:'user:foreign'},docs:{activities:[{id:'a',data:{activity:'Backup',tag:'Work',timestamp:'2026-12-11T08:00'}},{id:'b',data:{activity:'New',tag:'Work',timestamp:'2026-12-11T09:00'}}]}});
  const result=await ctx.BackupService.restore(db,'current',prepared,{isCurrent:uid=>uid==='current'});
  assert.equal(result.written,1);assert.equal(result.skipped,1);
  assert.equal(records.get('users/current/activities/a').activity,'Existing');
  assert.equal(records.get('users/current/activities/b').activity,'New');
  assert.ok(refs.every(path=>path.startsWith('users/current/')));
});

test('overwrite is explicit and a changed session prevents any write', async () => {
  const ctx=context();run(ctx,'js/backup-service.js');const {db,records}=database();
  const prepared={documents:[{collection:'activities',id:'a',data:{activity:'New'}}]};
  await assert.rejects(ctx.BackupService.restore(db,'A',prepared,{isCurrent:()=>false}));
  assert.equal(records.size,0);
  await ctx.BackupService.restore(db,'A',prepared,{isCurrent:()=>true,overwrite:true});
  assert.equal(records.get('users/A/activities/a').activity,'New');
});

test('CSV export neutralizes spreadsheet formulas and escapes quotes', () => {
  const ctx=context();run(ctx,'js/backup-service.js');
  const csv=ctx.BackupService.csv({docs:{activities:[{data:{activity:'=1+1',tag:'a"b',timestamp:'2026-12-11T08:00'}}]}});
  assert.ok(csv.includes("\"'=1+1\""));
  assert.ok(csv.includes('"a""b"'));
});
