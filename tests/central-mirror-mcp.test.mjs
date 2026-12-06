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
