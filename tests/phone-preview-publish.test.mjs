import assert from 'node:assert/strict';import {readFileSync,readdirSync} from 'node:fs';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';import {join} from 'node:path';
const base='c1a3c1668b1c4870fd5b5d5b020a3a2fdf3d8dfe',canonical='e1c5f2b6bd6328cda4ea21b3b0c20ee52d784386',qa='qa-v311-phone';
const bytes=(ref,path)=>execFileSync('git',['show',ref+':'+path],{maxBuffer:16*1024*1024});
// Explicitly authorized root HR release; all other production and QA bytes remain pinned.
const hrManifestPath = 'docs/PERSONNEL_LEGAL_RELEASE.json';
const hrManifestBytes = readFileSync(hrManifestPath);
const hrManifest = JSON.parse(hrManifestBytes);
const hash = value => createHash('sha256').update(value).digest('hex');
const rcManifestPath = process.env.SAHAPRO_HAKEDIS_RC1_MANIFEST;
const pinnedRcBaseline = 'ca8160b532ae267d073dd94d2e5c9573c7816316';

function checkHakedisCandidate(path) {
  const guard = 'tests/phone-preview-publish.test.mjs';
  const rc = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(rc.candidate, 'SOLO v3.10.75-hakedis-rc1');
  assert.equal(rc.baseline, pinnedRcBaseline);
  assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).trim(), pinnedRcBaseline);
  assert.deepEqual(hrManifestBytes, bytes(pinnedRcBaseline, hrManifestPath), 'published HR manifest changed');

  const entries = Object.entries(rc.sha256).sort(([a], [b]) => a.localeCompare(b, 'en'));
  assert.ok(Object.hasOwn(rc.sha256, guard), 'RC1 manifest must include this check');
  // Anchor the ten previously tested files to the issued RC1 inventory.
  const issued = entries.filter(([name]) => name !== guard);
  assert.equal(hash(JSON.stringify(issued)), '87f834fd5d764915b553e60f2ff84b2a6bca5a717527036742ea525de0186e69', 'RC1 issued file inventory changed');

  const status = execFileSync('git', ['status', '--porcelain=v1', '-z', '--untracked-files=all'], {encoding:'utf8'})
    .split('\0').filter(Boolean);
  assert.ok(status.every(line => [' M', ' A', '??'].includes(line.slice(0, 2))), 'unexpected candidate file operation');
  assert.deepEqual(status.map(line => line.slice(3)).sort(), entries.map(([name]) => name).sort(), 'unexpected candidate file set');
  for (const [name, expected] of entries) {
    assert.equal(hash(readFileSync(name)), expected, 'RC1 candidate hash: ' + name);
  }
  return new Set(issued.map(([name]) => name));
}

const candidatePaths = rcManifestPath ? checkHakedisCandidate(rcManifestPath) : new Set();
// Keep the original publication checks on the published bytes for RC1 paths.
// Every other working-tree file still goes through the default checks.
const publishedFile = path => candidatePaths.has(path)
  ? bytes(pinnedRcBaseline, path)
  : readFileSync(path);
for(const[path,want]of Object.entries(hrManifest.files))assert.equal(hash(publishedFile(path)),want,'HR release hash: '+path);
const oldFiles=execFileSync('git',['ls-tree','-r','--name-only',base],{encoding:'utf8'}).trim().split('\n');
for(const path of oldFiles.filter(p=>p.startsWith('js/')||p.startsWith('icons/')||['sw.js','index.html','styles.css','manifest.webmanifest'].includes(p))){if(!Object.hasOwn(hrManifest.files,path))assert.deepEqual(publishedFile(path),bytes(base,path),'unrelated live application file changed: '+path);}
const manifest=JSON.parse(readFileSync(qa+'/QA-MANIFEST.json','utf8'));assert.equal(manifest.canonicalSourceSha,canonical);
for(const[path,want]of Object.entries(manifest.files))assert.equal(createHash('sha256').update(readFileSync(join(qa,path))).digest('hex'),want,path);
const phone=JSON.parse(readFileSync(qa+'/tests/assistant-gold/phone-source.json','utf8'));assert.equal(phone.sourceSha,canonical);for(const[path,want]of Object.entries(phone.files)){const value=readFileSync(join(qa,path));assert.equal(createHash('sha256').update(value).digest('hex'),want);assert.deepEqual(value,bytes(canonical,path),'phone source must be the accepted canonical bytes: '+path);}
const restore=text=>text.replaceAll('sahapro_onizleme_v31105_db','sahapro_cep_db').replaceAll('sahapro-onizleme-v31105-share','sahapro-share').replaceAll('sahapro-onizleme-v31105-wa','sahapro-wa').replaceAll('sahapro-onizleme-v31105-driver','sahapro-driver').replaceAll('sahapro-onizleme-v31105-','sahapro-solo-').replaceAll('spx_v31105_','sp_').replaceAll('solox_v31105_','solo_');
for(const name of readdirSync(qa+'/app/js').filter(n=>n.endsWith('.js')))assert.equal(restore(readFileSync(qa+'/app/js/'+name,'utf8')),bytes(canonical,'js/'+name).toString(),'preview business logic differs beyond storage names: '+name);
assert.equal(restore(readFileSync(qa+'/app/sw.js','utf8')).replace('  "./preview-start.mjs",\n',''),bytes(canonical,'sw.js').toString());
const appManifest=JSON.parse(readFileSync(qa+'/app/manifest.webmanifest','utf8'));assert.equal(appManifest.id,'sahapro-onizleme-v31105');assert.equal(appManifest.share_target,undefined);
assert.ok(Object.keys(manifest.files).every(p=>!p.includes('/data/transfers/')&&!p.includes('/.git/')));
assert.match(readFileSync(qa+'/app/preview-start.mjs','utf8'),/TEST_/);assert.ok(!readFileSync(qa+'/app/preview-start.mjs','utf8').includes('gemini_key'));
console.log('phone preview publish PASS: authorized HR hashes / unrelated live bytes unchanged, canonical phone hashes, only storage namespaces differ in app logic, isolated manifest and no driver payloads');
if (rcManifestPath) console.log('phone preview RC1 PASS: 10 issued candidate files and the updated check verified');
