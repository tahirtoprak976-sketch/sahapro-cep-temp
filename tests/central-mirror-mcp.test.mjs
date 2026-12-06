import test from 'node:test';import assert from 'node:assert/strict';
import {createReadTools,toolDefinitions} from '../infrastructure/solo-mcp/read-tools.mjs';
import {mirrorDiagnostic} from '../infrastructure/solo-mcp/mirror-diagnostic.mjs';
const channel='00000000-0000-4000-8000-000000000001';
const head={revision:'19',captured_at:'2026-01-01T00:00:00Z',verified_at:'2026-01-01T00:00:01Z',checked_at:'2026-01-01T00:06:00Z',record_count:2,file_count:1};
test('read-only status with explicit stale marker',async()=>{
 const call=createReadTools({channel,query:async(sql,p)=>{assert.match(sql,/^with head as \(select/);assert.deepEqual(p,[channel]);return [head];}});
 const s=await call('sync_status');assert.equal(s.stale,true);assert.equal(s.primary_ready,false);assert.equal(s.revision,19);
 assert.deepEqual(toolDefinitions.map(t=>t.name),['sync_status','list_records']);await assert.rejects(call('submit_approved_packet'),/INVALID_ARGUMENTS/);
});
test('bound parameters, projected fields, revision and page limit',async()=>{
 const rows=[{id:'a',payload:{id:'wrong',date:'2026-01-01',quantity:5,raw_message:'TEST secret',vehicle_type:{nested:'TEST'}}},{id:'b',payload:{quantity:3}}];
 const call=createReadTools({channel,query:async(sql,p)=>{assert.match(sql,/r.channel=h.channel/);assert.match(sql,/deleted_at/);assert.equal(p[0],channel);assert.equal(p[1],'work_records');assert(!p[2].includes('raw_message'));assert.equal(p[4],'2026-01-01');assert.equal(p[7],2);return [{...head,records:rows}];}});
 const v=await call('list_records',{store:'work_records',limit:1,date_from:'2026-01-01'});assert.deepEqual(v.records,[{id:'a',date:'2026-01-01',quantity:5}]);assert.equal(v.next,'a');
 await assert.rejects(call('list_records',{store:'audit_log'}),/INVALID_ARGUMENTS/);
 await assert.rejects(call('list_records',{store:'work_records',after:'a'}),/INVALID_ARGUMENTS/);
 await assert.rejects(call('list_records',{store:'work_records',date_from:'2026-02-30'}),/INVALID_ARGUMENTS/);
 await assert.rejects(call('list_records',{store:'work_records',channel}),/INVALID_ARGUMENTS/);
});
test('revoked or missing channel fails closed; changed revision restarts',async()=>{
 const no=createReadTools({channel,query:async()=>[]});await assert.rejects(no('sync_status'),/MIRROR_UNAVAILABLE/);
 const call=createReadTools({channel,query:async()=>[{...head,records:[]}]});await assert.rejects(call('list_records',{store:'work_records',expected_revision:18}),/REVISION_CHANGED_RESTART/);
});
test('local diagnostics do not copy exception or credentials',()=>{
 const d=mirrorDiagnostic('revision',Error('TEST-secret'),'2026-01-01T00:00:00Z');assert.equal(d.phase,'revision');assert.equal(d.state,'waiting');assert(!JSON.stringify(d).includes('TEST-secret'));assert.equal(mirrorDiagnostic('TEST-secret').phase,'unknown');
});

import {analyzeRecovery} from '../infrastructure/solo-mcp/recovery-preflight.mjs';
import {createHash} from 'node:crypto';
const canon=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(canon).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}';
const hash=v=>createHash('sha256').update(canon(v)).digest('hex');
const recoveryFixture=()=>{
 const stores=['work_records',...Array.from({length:50},(_,i)=>'TEST_'+i)];
 const central={format:'SAHAPRO_LIVE_MIRROR_V1',device_id:'TEST_device',stores,records:[{store:'work_records',id:'TEST_old',sha256:'a'.repeat(64)}],files:[]};
 const phone=structuredClone(central);phone.records.push({store:'work_records',id:'TEST_new',sha256:'b'.repeat(64)});
 const cursor={channel:'TEST_channel',revision:18,source_sha256:'c'.repeat(64)};
 const head={channel:cursor.channel,device_id:phone.device_id,enabled:true,primary_ready:false,revision:19,source_sha256:hash(central),record_count:1,file_count:0};
 return {phone,central,head,cursor,historicalReceipt:{...cursor}};
};
test('recovery preflight binds lineage, exact head and source; no write permission',()=>{
 const f=recoveryFixture(),r=analyzeRecovery(f);assert.equal(r.status,'OWNER_REVIEW_REQUIRED');assert.equal(r.can_write,false);assert.equal(r.records.added.length,1);
 f.phone.records.shift();assert.equal(analyzeRecovery(f).status,'BLOCKED_SOURCE_REMOVAL');
 f.historicalReceipt.source_sha256='d'.repeat(64);assert.throws(()=>analyzeRecovery(f),/UNVERIFIED_LINEAGE/);
});
test('recovery preflight rejects wrong device, modified head, duplicate rows',()=>{
 const f=recoveryFixture();f.phone.device_id='TEST_other';assert.throws(()=>analyzeRecovery(f),/UNVERIFIED_LINEAGE/);
 const g=recoveryFixture();g.central.records[0].sha256='f'.repeat(64);assert.throws(()=>analyzeRecovery(g),/UNVERIFIED_LINEAGE/);
 const h=recoveryFixture();h.phone.records.push(h.phone.records[0]);assert.throws(()=>analyzeRecovery(h),/INVALID_INDEX/);
});
