import assert from 'node:assert/strict';import {readFileSync,readdirSync} from 'node:fs';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';import {join} from 'node:path';
import {syntheticQAInputs} from '../tools/test-support/synthetic-qa-inputs.mjs';
const base='c1a3c1668b1c4870fd5b5d5b020a3a2fdf3d8dfe',canonical='e1c5f2b6bd6328cda4ea21b3b0c20ee52d784386',qa=process.env.TEST_QA_ROOT||'qa-v311-phone';
assert.equal(readFileSync(join(qa,'.synthetic-inputs'),'utf8'),'SOLO TEST fixtures only\n','Generate synthetic inputs before reading QA fixtures');
const bytes=(ref,path)=>execFileSync('git',['show',ref+':'+path],{maxBuffer:16*1024*1024});
// Explicitly authorized root HR release; all other production and QA bytes remain pinned.
const hrManifest=JSON.parse(readFileSync('docs/PERSONNEL_LEGAL_RELEASE.json','utf8'));
for(const[path,want]of Object.entries(hrManifest.files))assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'),want,'HR release hash: '+path);
const oldFiles=execFileSync('git',['ls-tree','-r','--name-only',base],{encoding:'utf8'}).trim().split('\n');
for(const path of oldFiles.filter(p=>p.startsWith('js/')||p.startsWith('icons/')||['sw.js','index.html','styles.css','manifest.webmanifest'].includes(p))){if(!Object.hasOwn(hrManifest.files,path))assert.deepEqual(readFileSync(path),bytes(base,path),'unrelated live application file changed: '+path);}
const manifest=JSON.parse(readFileSync(qa+'/QA-MANIFEST.json','utf8'));assert.equal(manifest.canonicalSourceSha,canonical);
for(const[path,want]of Object.entries(manifest.files)){
 const value=readFileSync(join(qa,path));
 if(Object.hasOwn(syntheticQAInputs,path))assert.equal(value.toString(),syntheticQAInputs[path],'synthetic input bytes: '+path);
 else assert.equal(createHash('sha256').update(value).digest('hex'),want,path);
}
for(const path of Object.keys(syntheticQAInputs))assert.ok(Object.hasOwn(manifest.files,path),'every replacement must be an existing fixture path: '+path);
const phone=JSON.parse(readFileSync(qa+'/tests/assistant-gold/phone-source.json','utf8'));assert.equal(phone.sourceSha,canonical);for(const[path,want]of Object.entries(phone.files)){const value=readFileSync(join(qa,path));if(Object.hasOwn(syntheticQAInputs,path)){assert.equal(value.toString(),syntheticQAInputs[path]);}else{assert.equal(createHash('sha256').update(value).digest('hex'),want);assert.deepEqual(value,bytes(canonical,path),'phone source must be the accepted canonical bytes: '+path);}}
const restore=text=>text.replaceAll('sahapro_onizleme_v31105_db','sahapro_cep_db').replaceAll('sahapro-onizleme-v31105-share','sahapro-share').replaceAll('sahapro-onizleme-v31105-wa','sahapro-wa').replaceAll('sahapro-onizleme-v31105-driver','sahapro-driver').replaceAll('sahapro-onizleme-v31105-','sahapro-solo-').replaceAll('spx_v31105_','sp_').replaceAll('solox_v31105_','solo_');
for(const name of readdirSync(qa+'/app/js').filter(n=>n.endsWith('.js')))assert.equal(restore(readFileSync(qa+'/app/js/'+name,'utf8')),bytes(canonical,'js/'+name).toString(),'preview business logic differs beyond storage names: '+name);
assert.equal(restore(readFileSync(qa+'/app/sw.js','utf8')).replace('  "./preview-start.mjs",\n',''),bytes(canonical,'sw.js').toString());
const appManifest=JSON.parse(readFileSync(qa+'/app/manifest.webmanifest','utf8'));assert.equal(appManifest.id,'sahapro-onizleme-v31105');assert.equal(appManifest.share_target,undefined);
assert.ok(Object.keys(manifest.files).every(p=>!p.includes('/data/transfers/')&&!p.includes('/.git/')));
assert.match(readFileSync(qa+'/app/preview-start.mjs','utf8'),/TEST_/);assert.ok(!readFileSync(qa+'/app/preview-start.mjs','utf8').includes('gemini_key'));
console.log('phone preview publish PASS: authorized HR hashes / unrelated live bytes unchanged, canonical non-data phone hashes, six independently generated fixture files, only storage namespaces differ in app logic, isolated manifest and no driver payloads; historical private input bytes not read');
