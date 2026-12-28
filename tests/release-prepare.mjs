import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {embedHistory} from '../tools/release-history.mjs';
import {prepareRelease} from '../tools/release.mjs';

const paths=['package.json','dist/index.html','README.md','CHANGELOG.md'];
const page=(build,version)=>'<meta name="falcon-build" content="'+build+'">\n'+
  '<span class="version">'+version+' <b>Alpha</b></span>\n<!-- release-history -->\n<!-- end-release-history -->\n';

function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'falcon-prepare-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  mkdirSync(join(root,'dist'));
  const write=(name,data)=>writeFileSync(join(root,name),data);
  const read=name=>readFileSync(join(root,name),'utf8');
  const snapshot=()=>paths.map(read);
  write(paths[0],JSON.stringify({homepage:'https://game.example/',version:'0.1.9'}));
  write(paths[1],page('dev','0.1.9'));
  write(paths[2],'[Alpha 0.1.9](CHANGELOG.md)\n');
  write(paths[3],'# Release notes\n\n## 0.1.9 · Alpha\n\n- Previous patch.\n');
  const status={current:'alpha-9',phase:'ready',next:''};
  const live={html:page(status.current,'0.1.9'),http:200};
  const requests=[];
  async function request(url,options){
    assert.equal(url.origin,'https://game.example');
    assert.equal(options.redirect,'error');
    assert.equal(options.cache,'no-store');
    requests.push(url.pathname);
    if(url.pathname==='/multiplayer/update')return Response.json(status);
    assert.equal(url.pathname,'/');
    return new Response(live.html,{status:live.http});
  }
  return {run:(...args)=>prepareRelease(args,{root,request}),read,write,snapshot,status,live,requests};
}

test('preview validates the live build, increments patch and leaves the checkout alone',async t=>{
  const {run,requests,snapshot}=fixture(t);
  const before=snapshot();
  const plan=await run('--dry-run','Clearer alerts.','New camera.');
  assert.equal(plan.target,'0.1.10');
  assert.deepEqual(plan.changes,paths);
  assert.deepEqual(plan.notes,['- Clearer alerts.','- New camera.']);
  assert.deepEqual(requests,['/multiplayer/update','/']);
  assert.deepEqual(snapshot(),before);
});

test('preparation is repeatable until the change is live and preserves older notes',async t=>{
  const {run,read,snapshot,status,live}=fixture(t);
  const first=await run('Clearer alerts.','New camera.');
  assert.deepEqual(first.changes,paths);
  const before=snapshot();
  assert.equal(JSON.parse(before[0]).version,'0.1.10');
  assert.equal(before[1],embedHistory(page('dev','0.1.10'),before[3]));
  assert.equal(before[2],'[Alpha 0.1.10](CHANGELOG.md)\n');
  assert.deepEqual((await run('Clearer alerts.','New camera.')).changes,[]);
  assert.deepEqual(snapshot(),before);
  assert.deepEqual((await run('New camera.','Fewer stalls.')).changes,['dist/index.html','CHANGELOG.md']);
  const notes=read(paths[3]);
  assert.equal(notes,'# Release notes\n\n## 0.1.10 · Alpha\n\n- Clearer alerts.\n- New camera.\n- Fewer stalls.\n\n## 0.1.9 · Alpha\n\n- Previous patch.\n');
  status.current='alpha-10';
  live.html=page(status.current,'0.1.10');
  assert.equal((await run('Better lighting.')).target,'0.1.11');
  assert.equal(read(paths[1]),embedHistory(page('dev','0.1.11'),read(paths[3])));
  assert.ok(read(paths[3]).endsWith(notes.slice(notes.indexOf('## '))));
});

test('reject missing or malformed release notes before checking the network',async t=>{
  const {run,requests,snapshot}=fixture(t);
  const before=snapshot();
  for(const args of [[],['  '],['--dry-run'],['first\nsecond'],['--typo'],['x'.repeat(201)]])
    await assert.rejects(run(...args),/brief changelog/);
  assert.deepEqual(requests,[]);
  assert.deepEqual(snapshot(),before);
});

test('a busy service, partial rollout or incorrect live label cannot consume a patch',async t=>{
  const {run,status,live,snapshot}=fixture(t);
  const before=snapshot();
  const prepare=()=>run('Clearer alerts.');
  status.phase='draining';
  await assert.rejects(prepare(),/ready/);
  status.phase='ready';status.next='another';
  await assert.rejects(prepare(),/ready/);
  status.next='';live.http=503;
  await assert.rejects(prepare(),/HTTP 503/);
  live.http=200;live.html=page('stale','0.1.9');
  await assert.rejects(prepare(),/IDs differ/);
  live.html=page(status.current,'0.1.9')+page(status.current,'0.1.9');
  await assert.rejects(prepare(),/live build stamp/);
  live.html=page(status.current,'0.1.09');
  await assert.rejects(prepare(),/Invalid live/);
  live.html=page(status.current,'0.1.11');
  await assert.rejects(prepare(),/Checkout version/);
  assert.deepEqual(snapshot(),before);
});

test('inconsistent local metadata is rejected before changing any file',async t=>{
  const {run,write,read,snapshot}=fixture(t);
  for(const [file,value,pattern] of [
    [paths[0],'{"version":"0.1.9","homepage":"http://game.example/"}',/HTTPS/],
    [paths[1],page('prod','0.1.9'),/dev checkout/],
    [paths[2],'[Alpha 0.1.6](CHANGELOG.md)',/matching package/],
    [paths[3],'# Release notes\n\n## 0.1.6 · Alpha\n',/headings/]
  ]){
    const original=read(file);
    write(file,value);
    const before=snapshot();
    await assert.rejects(run('One note.'),pattern);
    assert.deepEqual(snapshot(),before);
    write(file,original);
  }
});

test('the project release command can preview the checkout against a stamped fixture',async()=>{
  const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url)));
  assert.equal(pkg.scripts['release:prepare'],'node tools/release.mjs');
  const request=async url=>url.pathname==='/'?new Response(page('live',pkg.version)):
    Response.json({current:'live',phase:'ready',next:''});
  const plan=await prepareRelease(['--dry-run','Fixture only.'],{request});
  assert.deepEqual(plan.changes,paths);
});

test('skipping an unpublished patch creates one entry and is safe to retry',async t=>{
  const {run,read,snapshot}=fixture(t);
  for(const target of ['0.1.8','0.1.9','0.1.010','0.1.11x','0.2.1','1.1.10',''])
    await assert.rejects(run('--target='+target,'Change.'),/higher patch/);
  await assert.rejects(run('--target=0.1.10','--target=0.1.11','Change.'),/one target/);
  assert.equal((await run('New stores.','--target=0.1.11')).target,'0.1.11');
  const saved=snapshot();
  assert.deepEqual((await run('--target=0.1.11','New stores.')).changes,[]);
  assert.deepEqual(snapshot(),saved);
  assert.ok(!read(paths[3]).includes('0.1.10'));
  assert.match(read(paths[1]),/New stores\./);
  assert.match(read(paths[1]),/Previous patch\./);
});

test('notes are encoded as text and the generated dropdown tracks every Alpha release',async t=>{
  const {run,read}=fixture(t);
  await run('Alpha <test> & $&.');
  assert.match(read(paths[1]),/Alpha &lt;test&gt; &amp; \$&amp;\./);
  const readProject=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
  const page=readProject('dist/index.html'),log=readProject('CHANGELOG.md');
  const ids=[...log.matchAll(/^## ([\d.]+) · Alpha\r?$/gm)].map(m=>m[1]);
  assert.equal(page,embedHistory(page,log));
  assert.equal(ids[0],JSON.parse(readProject('package.json')).version);
  assert.equal(page.split('role="tabpanel"').length-1,ids.length);
  for(const id of ids)assert.ok(page.includes('id="release-'+id.replaceAll('.','-')+'"'));
  assert.ok(page.includes('aria-controls="releaseHistory"'));
});
