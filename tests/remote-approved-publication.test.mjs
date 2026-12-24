import assert from 'node:assert/strict';import {readdirSync,readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {pathToFileURL} from 'node:url';
import {REMOTE_ID,REMOTE_FORMAT} from '../js/remote-approved-core.js';import {REMOTE_BOX,MAX_REMOTE_BOX,createRemoteAuthority,sealRemoteBox,openRemoteBox} from '../js/remote-approved-crypto.js';
const root=mkdtempSync(join(tmpdir(),'TEST-remote-publication-')),dir=pathToFileURL(root+'/');
try {
const now=Date.parse('2026-11-04T12:00:00Z');
const {authority}=await createRemoteAuthority();
const packet={format:REMOTE_FORMAT,id:crypto.randomUUID(),approved:{confirmed:true,at:new Date(now).toISOString(),summary:'TEST publication approval',unpriced_rows:['TEST-r1'],tank_rows:[],new_cards:[]},pkg:{format:'SAHAPRO_HISTORY_V1',title:'TEST package',rows:[{row_id:'TEST-r1',kind:'work',date:'2026-11-04',customer:'TEST customer',vehicle:'TEST truck',work_type:'Moloz Nakliye',quantity:2,unit:'Sefer',unit_price:null,settlement_status:'unbilled_unpaid',description:'TEST work'}]}};
const sealed=await sealRemoteBox([packet],authority,{now});
writeFileSync(new URL(authority.channel+'.json',dir),sealed);
assert.deepEqual((await openRemoteBox(sealed,authority,{now}))[0].packet,packet);
let files=0;
for(const file of readdirSync(dir)){if(file==='README.md')continue;assert.ok(file.endsWith('.json')&&REMOTE_ID.test(file.slice(0,-5)),'Yalnız şifreli UUID kutuları');const raw=readFileSync(new URL(file,dir));assert.ok(raw.length<=MAX_REMOTE_BOX);const box=JSON.parse(raw);assert.deepEqual(Object.keys(box).sort(),['format','channel','created_at','expires_at','iv','ciphertext'].sort());assert.equal(box.format,REMOTE_BOX);assert.equal(box.channel,file.slice(0,-5));for(const v of Object.values(box))assert.equal(typeof v,'string');assert.match(box.iv,/^[A-Za-z0-9_-]{16}$/);assert.match(box.ciphertext,/^[A-Za-z0-9_-]+$/);assert.ok(!raw.toString().includes('SPAR1.'));files++;}
assert.equal(files,1,'Nonempty synthetic publication must be validated');
console.log('remote approved publication TEST PASS: freshly generated envelope only; real publication not read');
} finally { rmSync(root,{recursive:true,force:true}); }
