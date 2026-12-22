import assert from 'node:assert/strict';
import {ENTITY_STORES,APP_ID,SCHEMA_VERSION,mergePreview} from '../js/core.js';
import {inspectRows,inspectFiles,readHealthBackup} from '../js/backup-health.js';
import {encodeBackup} from '../js/backup-crypt.js';
import {readFile} from 'node:fs/promises';
const phone={data:Object.fromEntries(ENTITY_STORES.map(k=>[k,[]])),drafts:[1,2].map(i=>({form:'pdf_history_file:'+i,blob:new Blob(['test'])})),meta:[{key:'device_install_id',value:'test-device'}],attachments:Array.from({length:85},(_,i)=>({id:'a'+i,size:1,blob:new Blob(['A'])}))};
phone.data.work_records=Array.from({length:3627},(_,i)=>({id:'demo'+i,quantity:3}));
for(let i=0;i<39;i++)phone.data.work_records[i].optional=undefined;
const obj={app:APP_ID,schema_version:SCHEMA_VERSION,coverage:{consistent_snapshot:true,attachments_included:true},data:phone.data,meta:phone.meta,attachments:phone.attachments.map(({blob,...x})=>({...x,base64:'QQ=='})),part:{of:1,no:1,totals:{records:3627,attachments:85,attachment_bytes:85}}};
const file=new File([await encodeBackup(obj,'example')],'x.sahapro');
const b=await readHealthBackup(file,'example');
const a=structuredClone(phone);
const expected={same:3588,format:39,content:0,phoneOnly:0,backupOnly:0};
assert.deepEqual(inspectRows(phone,b).summary,expected);
assert.deepEqual(inspectRows(phone).summary,expected);
assert.equal(mergePreview(phone.data.work_records,b.data.work_records).conflict.length,39);
assert.deepEqual(await inspectFiles(phone,b),{same:85,count:85,drafts:2,issues:[]});
assert.deepEqual(a,phone);
await assert.rejects(readHealthBackup(file,'wrong'));
for(let i=0;i<39;i++)a.data.work_records[i].quantity++;
const content=inspectRows(a,b);assert.equal(content.summary.content,39);assert.equal(content.summary.format,0);
assert.equal(content.changes[38].fields.find(f=>f.key==='quantity').b,'4');
const x=structuredClone(b);x.data.work_records.reverse();
assert.equal(inspectRows(phone,x).changes[0].n,39);
x.data.work_records[0].id='different';assert.equal(inspectRows(phone,x).summary.phoneOnly,1);assert.equal(inspectRows(phone,x).summary.backupOnly,1);
x.data.work_records[1].id='different';assert.throws(()=>inspectRows(phone,x),/format/);
x.part.of=2;assert.throws(()=>inspectRows(phone,x),/parts/);
a.meta[0].value='other';assert.throws(()=>inspectRows(a,b),/device/);
a.attachments[0].blob=new Blob(['B']);a.attachments[1].id='other';a.attachments[2].type='changed';
assert.equal((await inspectFiles(a,b)).issues.length,4);
b.data.work_records[1].password='secret-value';assert(!JSON.stringify(inspectRows(phone,b)).includes('secret-value'));
const src=await readFile(new URL('../js/backup-health.js',import.meta.url),'utf8');
assert(!/restoreBackup|fetch\(|metaSet|localStorage|readwrite|innerHTML\s*\+=/.test(src));
const sw=await readFile(new URL('../sw.js',import.meta.url),'utf8');
for(const f of ['js','css'])assert(sw.includes('./js/backup-health.'+f));
console.log('PASS · 3627 records, 3588 identical, 39 conflicts, 85 attachments, 2 drafts, guards and immutability');

import test from 'node:test';
import {mountHealth} from '../js/backup-health.js';

test('All stores use production preview rules, including nested fields, deleted rows and missing values',()=>{
 const data=Object.fromEntries(ENTITY_STORES.map(k=>[k,[
  {id:'1',nullable:null},{id:'2',detail:{optional:undefined}},
  {id:'3',deleted_at:null},{id:'4',array:[undefined]},
  {id:'5',amount:0}
 ]]));
 const local={...phone,data};
 const backup={...obj,part:undefined,data:JSON.parse(JSON.stringify(data))};
 for(const store of ENTITY_STORES){
  local.data[store][2].deleted_at='2000-01-01';
  local.data[store][4].amount='0';
 }
 const r=inspectRows(local,backup);
 assert.equal(r.summary.same,ENTITY_STORES.length);
 assert.equal(r.summary.content,ENTITY_STORES.length*2);
 assert.equal(r.summary.format,ENTITY_STORES.length*2);
 for(const k of ENTITY_STORES){
  const conflicts=mergePreview(data[k],backup.data[k]).conflict;
  assert.equal(r.changes.filter(row=>row.store===k).length,conflicts.length)
 }
});

test('Reject unsupported, incomplete or ambiguous input',async()=>{
 const saved=await readHealthBackup(file,'example');
 for(const changes of [{app:'other'},{schema_version:9},{coverage:{}},{data:{}},{meta:[]},
  {meta:[...saved.meta,...saved.meta]},{device_install_id:'mismatch'},{attachments:[]}]){
  assert.throws(()=>inspectRows(phone,{...saved,...changes}));
 }
 await assert.rejects(readHealthBackup(new File(['{}'],'plain.json'),'test'));
 await assert.rejects(readHealthBackup(new File([new Uint8Array(await file.arrayBuffer()).slice(0,-1)],'broken'),'example'));
 await assert.rejects(readHealthBackup(file,''));
 saved.attachments[0].size++;
 await assert.rejects(inspectFiles(phone,saved));
});

test('Locked sessions never read a snapshot and clear invalidates in-flight scans',async()=>{
 const controls=new Map(),host={classList:{add(){}},querySelector(key){
  if(!controls.has(key))controls.set(key,{value:'',textContent:'',hasChildNodes(){return !!this.textContent},replaceChildren(){this.textContent=''}});
  return controls.get(key)
 }};
 let allowed=false,reads=0,complete;
 const clear=mountHealth(host,()=>{reads++;return new Promise(resolve=>{complete=resolve})},()=>allowed);
 const probe=controls.get('[data-probe]'),out=controls.get('[data-results]');
 await probe.onclick();assert.equal(reads,0);
 allowed=true;
 const inFlight=probe.onclick();assert.equal(reads,1);clear();complete(phone);await inFlight;
 assert.equal(out.textContent,'');
 const revoked=probe.onclick();allowed=false;complete(phone);await revoked;
 assert.equal(out.textContent,'');
});
