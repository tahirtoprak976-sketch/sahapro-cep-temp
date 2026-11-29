#!/usr/bin/env node
// Generates a rollback-only integration proof with synthetic data. No production credentials.
import{randomUUID}from'node:crypto';import{writeFile}from'node:fs/promises';
import{buildBackup,ENTITY_STORES}from'../js/core.js';
import{prepareShadow,importStatements,canonical,sql,sha}from'./lib/central-shadow.mjs';
const out=process.argv[2];if(!out)throw Error('Synthetic SQL output path required');
const channel=randomUUID(),other=randomUUID(),data=Object.fromEntries(ENTITY_STORES.map(s=>[s,[]]));
data.customers=[{id:'TEST-c151',name:"TEST O'Brien \\'; source text"},{id:'TEST-😀151',name:'TEST UTF8 source'}];
data.work_records=[{id:'TEST-w151',customer_id:'TEST-c151',date:'2026-01-02',quantity:2,unit:'Sefer',price_snapshot:{unit_price:123.45,total:296.28,kdv_rate:20}}];
data.cash_records=[{id:'TEST-money151',customer_id:'TEST-c151',amount:37.25}];
const content=Buffer.alloc(196615);for(let i=0;i<content.length;i++)content[i]=i%251;
const make=(d,at,attachments)=>({...buildBackup(d,'TEST-device151',at),coverage:{consistent_snapshot:true,attachments_included:true},attachments});
const backup=make(data,'2026-01-03T00:00:00.000Z',[{id:'TEST-f151',record_type:'work',record_id:'TEST-w151',name:'TEST original151.bin',size:content.length,type:'application/octet-stream',base64:content.toString('base64')}]);
const prep=b=>prepareShadow([b],{channel,sourceFiles:[{sha256:sha(JSON.stringify(b)),bytes:Buffer.byteLength(JSON.stringify(b))}]}),p=prep(backup),older=prep(make(Object.fromEntries(ENTITY_STORES.map(s=>[s,[]])),'2026-01-01T00:00:00.000Z',[])),steps=[...importStatements(p)],oldSteps=[...importStatements(older)],id=sql(p.manifest.id)+'::uuid';
const expect=(statement,message)=>`do $proof$ declare rejected boolean:=false;begin begin ${statement} exception when others then if sqlerrm not like ${sql('%'+message+'%')} then raise;end if;rejected:=true;end;if not rejected then raise exception 'TEST missing rejection';end if;end;$proof$;\n`;
let query=`begin;\nset local standard_conforming_strings=off;\ninsert into solo_access.devices(channel,token_hash,expires_at)values(${sql(channel)}::uuid,${sql('0'.repeat(64))},now()+interval'1 hour'),(${sql(other)}::uuid,${sql('0'.repeat(64))},now()+interval'1 hour');\n`;
query+=steps[0].sql;
query+=expect(`perform solo_central.finalize_snapshot(${id});`,'Source store incomplete');
query+=expect(`perform solo_central.stage_snapshot(${id},${sql(canonical({...p.manifest,mode:'TEST-wrong-mode'}))},${sql(sha(canonical({...p.manifest,mode:'TEST-wrong-mode'})))});`,'Invalid shadow manifest');
const two=p.records.slice(0,2),bad=[two[0],{...two[1],sha256:'0'.repeat(64)}];
query+=expect(`perform solo_central.put_records(${id},${sql(JSON.stringify(bad))}::jsonb);`,'Record does not match source');
query+=`do $proof$ begin if exists(select1 from solo_central.records where snapshot_id=${id})then raise exception'TEST record batch partially committed';end if;end;$proof$;\n`;
for(const step of steps.filter(x=>x.name.endsWith('-records.sql')))query+=step.sql;
query+=expect(`perform solo_central.finalize_snapshot(${id});`,'Source file incomplete');
query+=expect(`perform solo_central.put_file_chunk(${id},'TEST-f151',0,'AAAA',${sql('0'.repeat(64))});`,'File part checksum differs');
for(const step of steps.filter(x=>x.name.endsWith('-file.sql')))query+=step.sql;
query+=steps.at(-1).sql;
// Complete replay, including file chunks already consolidated, must not change the verified copy.
for(const step of steps)query+=step.sql;
query+=expect(`update solo_central.records set canonical_json='{"id":"TEST-w151","quantity":99}'where snapshot_id=${id} and entity_id='TEST-w151';`,'Verified source is immutable');
query+=expect(`update solo_central.files set content='x'::bytea where snapshot_id=${id};`,'Verified source is immutable');
query+=expect(`update solo_central.snapshots set status='loading',verified_at=null where id=${id};`,'Verified snapshot is immutable');
query+=expect(`insert into solo_central.heads(channel,snapshot_id)values(${sql(other)}::uuid,${id});`,'foreign key');
for(const step of oldSteps)query+=step.sql;
query+=`do $proof$ declare r jsonb;begin r:=solo_central.snapshot_report(${id});if r->>'status'<>'verified_readonly' or r->>'manifest_sha256'<>${sql(p.manifestHash)} or r->>'primary_ready'<>'false' or jsonb_array_length(r->'stores')<>50 or r->'files'->0->>'sha256'<>${sql(sha(content))} or (select count(*)from solo_central.records where snapshot_id=${id})<>4 or (select snapshot_id from solo_central.heads where channel=${sql(channel)}::uuid)<>${id} or exists(select1 from solo_central.file_chunks where snapshot_id=${id})then raise exception'TEST final readback or stale head failed';end if;end;$proof$;\n`;
for(const role of['anon','authenticated'])query+=`set local role ${role};\n`+expect(`perform count(*)from solo_central.records;`,'permission denied')+expect(`perform solo_central.snapshot_report(${id});`,'permission denied')+'reset role;\n';
query+=`rollback;\nselect 'PASS: exact source rows/money and multi-part original file; missing/corrupt/partial imports rejected; replay, immutability, tenant FK, older-head guard; anon/auth denied; rollback clean' as result,(select count(*)from solo_central.snapshots)as remaining_shadow_snapshots,(select count(*)from solo_access.devices where channel in(${sql(channel)}::uuid,${sql(other)}::uuid))as remaining_test_devices;\n`;
query=query.replaceAll('select1','select 1');await writeFile(out,query,{mode:0o600});console.log(JSON.stringify({file:out,bytes:Buffer.byteLength(query),synthetic:true,rollback:true}));
