const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const files = require('../scripts/public-files.js');

test('every public page uses external scripts, a restrictive CSP and pinned CDN integrity', () => {
  for (const file of files.filter(file => file.endsWith('.html'))) {
    const html = fs.readFileSync(path.resolve(__dirname,'..',file),'utf8');
    assert.match(html,/http-equiv="Content-Security-Policy"/);
    assert.match(html,/object-src 'none'/);
    assert.doesNotMatch(html,/<script\b(?![^>]*\bsrc=)[^>]*>/i);
    assert.doesNotMatch(html,/\son\w+\s*=/i);
    const policy = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
    assert.doesNotMatch(policy.split(';').find(rule => rule.includes('script-src')),/unsafe-inline|unsafe-eval/);
    for (const match of html.matchAll(/<script\b[^>]*src="(https:[^"]+)"[^>]*>/g)) {
      assert.match(match[0],/integrity="sha384-[A-Za-z0-9+/=]+"/);
      assert.match(match[0],/crossorigin="anonymous"/);
      assert.match(match[1],/13\.4\.0|chart\.js@4\.5\.1/);
    }
    for (const match of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
      if (/^(https?:|data:)/.test(match[1])) continue;
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(file),match[1].split(/[?#]/)[0]));
      assert.ok(files.includes(target),`${file} references unpublished ${target}`);
    }
  }
});

test('all published JavaScript parses and historical prototypes are excluded', () => {
  assert.ok(!files.some(file => /archive|mockup|\.original$|^js\/app(?:-statistics)?\.js$/.test(file)));
  for (const file of files.filter(file => file.endsWith('.js'))) new vm.Script(fs.readFileSync(path.resolve(__dirname,'..',file),'utf8'),{filename:file});
  const config = require('../firebase.json');
  assert.equal(config.hosting.public,'dist');
  assert.ok(config.hosting.headers[0].headers.some(header=>header.key==='Content-Security-Policy' && header.value.includes("frame-ancestors 'none'")));
});

test('service worker ignores remote requests, non-public paths, tokens and other app caches', async () => {
  const handlers={},deleted=[];
  const ctx={URL,Set,Promise,Response,fetch:()=>{throw Error('Network should not be used for excluded paths');},self:{location:{href:'https://example.test/time/service-worker.js'},addEventListener:(name,fn)=>handlers[name]=fn,clients:{claim:async()=>{}},skipWaiting(){}},caches:{keys:async()=>['time-old','another-app'],delete:async key=>deleted.push(key)}};
  vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../service-worker.js'),'utf8'),ctx);
  for (const url of ['https://firestore.googleapis.com/data','https://example.test/time/js/config.js?token=secret','https://example.test/time/archive/t46.html','https://example.test/private.json']) {
    let intercepted=false;
    handlers.fetch({request:{method:'GET',url},respondWith(){intercepted=true;}});
    assert.equal(intercepted,false,url);
  }
  let activation;
  handlers.activate({waitUntil:promise=>activation=promise});await activation;
  assert.deepEqual(deleted,['time-old']);
});

test('GitHub Pages exclusions match the public build', () => {
  const root = path.resolve(__dirname, '..');
  const config = fs.readFileSync(path.join(root, '_config.yml'), 'utf8');
  const excludes = new Set([...config.matchAll(/^  - (.+)$/gm)].map(match=>match[1].trim()));
  const visible = [];
  function visit(folder) {
    for (const entry of fs.readdirSync(path.join(root, folder), {withFileTypes:true})) {
      const file = path.posix.join(folder, entry.name);
      if (/^[._]/.test(entry.name) || excludes.has(file)) continue;
      if (entry.isDirectory()) visit(file);
      else visible.push(file);
    }
  }
  assert.equal(fs.existsSync(path.join(root, '.nojekyll')), false);
  visit('');
  assert.deepEqual(visible.sort(), [...files].sort());
});
