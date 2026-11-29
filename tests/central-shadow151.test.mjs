import assert from'node:assert/strict';
import{randomUUID}from'node:crypto';
import{ENTITY_STORES,buildBackup}from'../js/core.js';
import{encodeBackup,decodeBackup}from'../js/backup-crypt.js';
import{prepareShadow,importStatements,joinBackupParts,verifyReadback,sha}from'../tools/lib/central-shadow.mjs';
const channel=randomUUID(),data=Object.fromEntries(ENTITY_STORES.map(s=>[s,[]]));
data.customers=[{id:'TEST-customer151',name:"TEST O'Brien; SELECT is source text"}];
data.work_records=[{id:'TEST-work151',date:'2026-01-02',customer_id:data.customers[0].id,quantity:2,unit:'Sefer',description:'TEST source 😃',price_snapshot:{unit_price:123.45,kdv_rate:20,total:296.28}}];
data.cash_records=[{id:'TEST-cash151',date:'2026-01-02',customer_id:data.customers[0].id,amount:37.25,cash_type:'Müşteriden Para Alındı'}];
const bytes=Buffer.alloc(220000);for(let i=0;i<bytes.length;i++)bytes[i]=i%251;
const a={id:'TEST-file151',record_type:'work',record_id:'TEST-work151',name:'TEST original151.bin',type:'application/octet-stream',size:bytes.length,base64:bytes.toString('base64')};
const backup={...buildBackup(data,'TEST-device151','2026-01-03T00:00:00.000Z'),coverage:{consistent_snapshot:true,attachments_included:true},attachments:[a],meta:[{key:'TEST-local-only',value:'TEST original local setting'}]};
const before=JSON.stringify(backup),sourceFiles=[{sha256:sha(before),bytes:Buffer.byteLength(before)}],p=prepareShadow([backup],{channel,sourceFiles});assert.equal(JSON.stringify(backup),before);assert.equal(p.records.length,3);assert.equal(p.manifest.stores.length,50);assert.equal(p.manifest.files[0].parts,2);assert.equal(p.manifest.coverage.primary_ready,false);assert.equal(p.manifest.coverage.meta,false);assert(!JSON.stringify(p.manifest).includes('TEST-local-only'));
const statements=[...importStatements(p)];assert.equal(statements.filter(x=>x.name.endsWith('-file.sql')).length,2);assert(statements[1].sql.includes("O''Brien"));assert(!statements.some(x=>/insert into public|update work_records|delete from work_records/i.test(x.sql)));
assert.deepEqual(prepareShadow([backup],{channel,sourceFiles}).manifest,p.manifest,'same source identity is deterministic');
const result={snapshot_id:p.manifest.id,manifest_sha256:p.manifestHash,status:'verified_readonly',primary_ready:false,stores:p.manifest.stores,files:p.manifest.files};assert.equal(verifyReadback(p,result).verified,true);
assert.throws(()=>verifyReadback(p,{...result,status:'loading'}));assert.throws(()=>verifyReadback(p,{...result,primary_ready:true}));assert.throws(()=>verifyReadback(p,{...result,files:[]}));assert.throws(()=>verifyReadback(p,{...result,stores:result.stores.map((s,i)=>i? s:{...s,sha256:'0'.repeat(64)})}));
for(const mutate of[b=>delete b.data.customers,b=>b.data.customers.push(b.data.customers[0]),b=>b.attachments[0].base64='@@@',b=>b.attachments[0].size++,b=>b.coverage.attachments_included=false,b=>b.coverage.consistent_snapshot=false,b=>b.data.customers[0].name='TEST\u0000',b=>b.data.customers[0].name='TEST\ud800']){const b=structuredClone(backup);mutate(b);assert.throws(()=>prepareShadow([b],{channel,sourceFiles}));}
const P={set:'TEST-set151',of:2,totals:{records:3,attachments:1,attachment_bytes:bytes.length},index:[[a.id,a.record_type,a.record_id,2]]};
const one={...backup,attachments:[],part:{...P,no:1,part_attachments:0,part_attachment_bytes:0}},two={...backup,data:{},attachments:[a],part:{...P,no:2,part_attachments:1,part_attachment_bytes:bytes.length}};
assert.equal(joinBackupParts([two,one]).attachments.length,1);assert.throws(()=>joinBackupParts([one]));assert.throws(()=>joinBackupParts([one,{...two,part:{...two.part,part_attachment_bytes:1}}]));assert.throws(()=>joinBackupParts([one,{...two,exported_at:'2026-01-04T00:00:00.000Z'}]));
for(const password of['','TEST-backup-password151']){const encoded=await encodeBackup(backup,password),decoded=await decodeBackup(encoded,()=>password);assert.deepEqual(decoded,backup);assert.equal(prepareShadow([decoded],{channel,sourceFiles:[{sha256:sha(encoded),bytes:encoded.length}]}).records.length,3);}
console.log('central shadow151 PASS: native plain/encrypted backups and complete multipart; all50 stores, original IDs/money/file bytes preserved; no phone writes; deterministic replay; missing/duplicate/corrupt sources and unverified readback rejected');
