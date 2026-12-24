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

import {makePending,verifyPendingReceipt,recoveryBeginRequest} from '../infrastructure/solo-mcp/recovery-client.mjs';
test('pending run recovery requires authenticated exact historical receipt and unchanged head',()=>{
 const f=recoveryFixture(),plan={hash:hash(f.phone),manifest:f.phone};
 const pending=makePending({channel:f.cursor.channel,device_id:f.phone.device_id,head:f.head,plan,run_id:'TEST_run'});
 const cursor={channel:f.cursor.channel,revision:19,source_sha256:f.head.source_sha256};
 const head={enabled:true,revision:20,source_sha256:plan.hash,record_count:2,file_count:0};
 const receipt={...head,run_id:'TEST_run'};
 const args={pending,receipt,head,channel:cursor.channel,device_id:f.phone.device_id,cursor};
 assert.equal(verifyPendingReceipt(args).revision,20);
 for(const bad of [{receipt:{...receipt,run_id:'wrong'}},{head:{...head,revision:21}},{cursor:f.cursor},{device_id:'wrong'},{receipt:null}])assert.throws(()=>verifyPendingReceipt({...args,...bad}),/PENDING_RECEIPT_UNVERIFIED/);
});
test('approved recovery begin binds exact reviewed source, cursor and head',()=>{
 const f=recoveryFixture(),review=analyzeRecovery(f),plan={hash:hash(f.phone),manifest:f.phone,text:canon(f.phone),captured_at:'2026-01-01T00:00:00Z'};
 const grant={id:'TEST_grant',channel:f.cursor.channel,device_id:f.phone.device_id,cursor_revision:18,cursor_hash:f.cursor.source_sha256,head_revision:19,head_hash:f.head.source_sha256,phone_hash:plan.hash,reviewed_diff_hash:review.diff_hash,expires_at:'2026-01-01T00:15:00Z'};
 const args={grant,review,plan,head:f.head,cursor:f.cursor,channel:grant.channel,device_id:grant.device_id,run_id:'TEST_run',now:Date.parse('2026-01-01T00:01:00Z')};
 assert.equal(recoveryBeginRequest(args).begin.base_revision,19);
 for(const bad of [{plan:{...plan,hash:'f'.repeat(64)}},{head:{...f.head,revision:20}},{now:Date.parse(grant.expires_at)},{review:{...review,records:{missing:['TEST_missing']}}},{grant:{...grant,reviewed_diff_hash:'f'.repeat(64)}}])assert.throws(()=>recoveryBeginRequest({...args,...bad}),/RECOVERY_REVIEW_REQUIRED/);
});

import {makeRecoveryPending,verifyRecoveryReceipt} from '../infrastructure/solo-mcp/recovery-client.mjs';
test('recovery receipt advances only the original cursor with a matching consumed grant',()=>{
 const f=recoveryFixture(),review=analyzeRecovery(f),plan={hash:hash(f.phone),manifest:f.phone,text:canon(f.phone),captured_at:'2026-01-01T00:00:00Z'};
 const grant={id:'TEST_grant',channel:f.cursor.channel,device_id:f.phone.device_id,cursor_revision:18,cursor_hash:f.cursor.source_sha256,head_revision:19,head_hash:f.head.source_sha256,phone_hash:plan.hash,reviewed_diff_hash:review.diff_hash,expires_at:'2026-01-01T00:15:00Z'};
 const {request,pending}=makeRecoveryPending({grant,review,plan,head:f.head,cursor:f.cursor,channel:grant.channel,device_id:grant.device_id,run_id:'TEST_run',now:Date.parse('2026-01-01T00:01:00Z')});
 assert.equal(request.grant_id,grant.id);assert.equal(pending.recovery.cursor_revision,18);
 const head={enabled:true,revision:20,source_sha256:plan.hash,record_count:2,file_count:0};
 const receipt={...head,head,run_id:'TEST_run',recovery:{grant_id:grant.id,cursor_revision:18,cursor_hash:f.cursor.source_sha256,head_revision:19,head_hash:f.head.source_sha256,phone_hash:plan.hash,reviewed_diff_hash:review.diff_hash}};
 const args={pending,receipt,channel:grant.channel,device_id:grant.device_id,cursor:f.cursor};
 assert.equal(verifyRecoveryReceipt(args).revision,20);
 for(const bad of [{receipt:{...receipt,recovery:null}},{receipt:{...receipt,recovery:{...receipt.recovery,grant_id:'wrong'}}},{receipt:{...receipt,head:{...head,revision:21}}},{cursor:{...f.cursor,revision:19}},{receipt:{...receipt,run_id:'wrong'}}])assert.throws(()=>verifyRecoveryReceipt({...args,...bad}),/UNVERIFIED/);
});

import {makeHandler as makeRecoveryHandler} from '../infrastructure/solo-mcp/recovery-handler.draft.mjs';
import {rpcName} from '../infrastructure/solo-mcp/recovery-route.mjs';
test('candidate HTTP routes are fixed, authenticated, bounded and redact unknown errors',async()=>{
 const seen=[], token='A'.repeat(43), request=(action,data,extra={},origin='https://tahirtoprak976-sketch.github.io',bearer=token)=>new Request('https://example.invalid',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+bearer,'Content-Type':'application/json'},body:JSON.stringify({channel,action,data,...extra})});
 const handler=makeRecoveryHandler({rpc:async a=>{seen.push(a);return {ok:true,value:{route:rpcName(a.p_action)}};}});
 for(const [action,name] of [['status','solo_live_mirror'],['confirm','solo_mirror_confirm'],['recovery_begin','solo_mirror_recovery_begin'],['receipt','solo_mirror_receipt'],['recovery_review','solo_mirror_recovery_review'],['recovery_grant','solo_mirror_recovery_grant'],['recovery_cancel','solo_mirror_recovery_cancel']]){
  const response=await handler(request(action,{}));assert.equal(response.status,200);assert.equal((await response.json()).result.route,name);
 }
 assert(seen.every(a=>a.p_token_hash!==token&&/^[a-f0-9]{64}$/.test(a.p_token_hash)));
 assert.equal((await handler(request('sql',{}))).status,400);
 assert.equal((await handler(request('receipt',{}, {rpc:'other'}))).status,400);
 assert.equal((await handler(request('receipt',{}, {},'https://evil.invalid'))).status,403);
 assert.equal((await handler(request('receipt',{}, {},undefined,'bad'))).status,401);
 assert.equal(seen.length,7);
 const denied=makeRecoveryHandler({rpc:async()=>({ok:false,code:'28000',message:'TEST secret'})});
 const response=await denied(request('receipt',{}));assert.equal(response.status,401);assert.deepEqual(await response.json(),{error:'Access denied'});
 const conflict=makeRecoveryHandler({rpc:async()=>({ok:false,message:'RECOVERY_CONFLICT'})});
 assert.equal((await (await conflict(request('recovery_begin',{}))).json()).error,'RECOVERY_CONFLICT');
 const unknown=makeRecoveryHandler({rpc:async()=>({ok:false,message:'TEST private data'})});
 assert.deepEqual(await (await unknown(request('receipt',{}))).json(),{error:'Request unavailable'});
});

import {createRecoveryJournal,KEYS} from '../infrastructure/solo-mcp/recovery-journal.mjs';
import {createRecoveryController} from '../infrastructure/solo-mcp/recovery-controller.mjs';
function journalFixture(){
 const f=recoveryFixture(),review=analyzeRecovery(f),plan={hash:hash(f.phone),manifest:f.phone,text:canon(f.phone),captured_at:'2026-01-01T00:00:00Z'};
 const binding={channel:f.cursor.channel,device_id:f.phone.device_id},grant={id:'TEST_grant',...binding,cursor_revision:18,cursor_hash:f.cursor.source_sha256,head_revision:19,head_hash:f.head.source_sha256,phone_hash:plan.hash,reviewed_diff_hash:review.diff_hash,expires_at:'2026-01-01T00:15:00Z'};
 const {pending}=makeRecoveryPending({grant,review,plan,head:f.head,cursor:f.cursor,...binding,run_id:'TEST_run',now:Date.parse('2026-01-01T00:01:00Z')});pending.captured_at=plan.captured_at;
 const nextHead={enabled:true,revision:20,source_sha256:plan.hash,record_count:2,file_count:0};
 const receipt={...nextHead,head:nextHead,run_id:'TEST_run',recovery:{grant_id:grant.id,cursor_revision:18,cursor_hash:f.cursor.source_sha256,head_revision:19,head_hash:f.head.source_sha256,phone_hash:plan.hash,reviewed_diff_hash:review.diff_hash}};
 let state={[KEYS.cursor]:f.cursor,[KEYS.pending]:null,[KEYS.device]:binding.device_id,[KEYS.consent]:{enabled:true,channel:binding.channel}};
 let ready=true,failCommit=false;
 const metaTxn=async(keys,fn)=>{const read=Object.fromEntries(keys.map(k=>[k,structuredClone(state[k]??null)])),out=fn(read);if(failCommit)throw Error('TEST interrupted transaction');state={...state,...structuredClone(out.set??{})};return structuredClone(out.result);};
 const journal=createRecoveryJournal({metaTxn,isReady:()=>ready});
 return {f,review,plan,binding,grant,pending,receipt,journal,metaTxn,state:()=>state,change:(k,v)=>{state[k]=v;},ready:v=>ready=v,fail:v=>failCommit=v};
}
test('journal writes pending before transfer and atomically commits only verified receipt',async()=>{
 const x=journalFixture();await x.journal.stage(x.pending);assert.equal(x.state()[KEYS.cursor].revision,18);assert.equal(x.state()[KEYS.pending].run_id,'TEST_run');
 await assert.rejects(x.journal.stage({...x.pending,run_id:'other'}),/JOURNAL_PENDING_CONFLICT/);
 await assert.rejects(x.journal.finalize({pending:x.pending,receipt:{...x.receipt,run_id:'wrong'}}),/UNVERIFIED/);
 x.fail(true);await assert.rejects(x.journal.finalize({pending:x.pending,receipt:x.receipt}),/interrupted/);x.fail(false);
 assert.equal(x.state()[KEYS.cursor].revision,18);assert.equal(x.state()[KEYS.pending].run_id,'TEST_run');
 const reopened=createRecoveryJournal({metaTxn:x.metaTxn,isReady:()=>true});await reopened.finalize({pending:x.pending,receipt:x.receipt});assert.equal(x.state()[KEYS.cursor].revision,20);assert.equal(x.state()[KEYS.pending],null);assert.equal(x.state()[KEYS.status].state,'verified');
});
test('journal rechecks consent, local cursor and session without persisting raw data',async()=>{
 const x=journalFixture();await assert.rejects(x.journal.stage({...x.pending,token:'TEST secret'}),/JOURNAL_INVALID/);
 await x.journal.stage(x.pending);x.change(KEYS.consent,{enabled:false,channel:x.binding.channel});await assert.rejects(x.journal.finalize({pending:x.pending,receipt:x.receipt}),/JOURNAL_HELD/);
 x.change(KEYS.consent,{enabled:true,channel:x.binding.channel});x.ready(false);await assert.rejects(x.journal.finalize({pending:x.pending,receipt:x.receipt}),/JOURNAL_HELD/);
 x.ready(true);x.change(KEYS.cursor,{...x.f.cursor,revision:17});await assert.rejects(x.journal.finalize({pending:x.pending,receipt:x.receipt}),/JOURNAL_CURSOR_CONFLICT/);
 assert.equal(x.state()[KEYS.pending].run_id,'TEST_run');
});
test('controller lost finish leaves journal, restart queries only exact receipt',async()=>{
 const x=journalFixture(),calls=[];let finished=false;
 const config={journal:x.journal,withLock:fn=>fn(),current:async()=>x.binding,call:async(a,d)=>{calls.push(a);if(a==='status')return x.f.head;if(a==='recovery_begin'){assert.equal(x.state()[KEYS.pending].run_id,'TEST_run');return {};}if(a==='finish'){finished=true;throw Error('TEST lost response');}if(a==='receipt'&&finished)return x.receipt;throw Error('unexpected');},capture:async()=>x.plan,publish:async(p,h,send,o)=>{await send('begin',{id:o.id,base_revision:h.revision,sha256:p.hash,manifest:p.text,captured_at:p.captured_at});await send('finish',{id:o.id});},reviewOwner:async()=>x.grant,reauth:async()=>true,now:()=>Date.parse('2026-01-01T00:01:00Z'),newId:()=> 'TEST_run'};
 const c=createRecoveryController(config);await assert.rejects(c.start(x.binding,x.review),/lost response/);assert.equal(x.state()[KEYS.cursor].revision,18);assert(x.state()[KEYS.pending]);
 const before=calls.length;const reopened=createRecoveryController(config);await reopened.checkPending(x.binding);assert.deepEqual(calls.slice(before),['receipt']);assert.equal(x.state()[KEYS.cursor].revision,20);assert.equal(x.state()[KEYS.pending],null);
});
test('owner cancellation and changed fresh source stop before staging or begin',async()=>{
 const x=journalFixture();let reads=0,calls=[];
 const config={journal:x.journal,withLock:fn=>fn(),current:async()=>x.binding,call:async(a)=>{calls.push(a);return x.f.head;},capture:async()=>++reads===1?x.plan:{...x.plan,hash:'f'.repeat(64)},publish:async()=>{throw Error('must not publish');},reviewOwner:async()=>x.grant,reauth:async()=>false,now:()=>Date.parse('2026-01-01T00:01:00Z'),newId:()=> 'TEST_run'};
 await assert.rejects(createRecoveryController(config).start(x.binding,x.review),/RECOVERY_HELD/);reads=0;await assert.rejects(createRecoveryController({...config,reauth:async()=>true}).start(x.binding,x.review),/RECOVERY_REVIEW_CHANGED/);
 assert(calls.every(a=>a==='status'));assert.equal(x.state()[KEYS.pending],null);assert.equal(x.state()[KEYS.cursor].revision,18);
});

import {requestReviewedGrant,requestServerReview} from '../infrastructure/solo-mcp/recovery-owner-link.mjs';
test('phone only reads exact review and owner-issued grant; waiting cannot authorize',async()=>{
 const f=recoveryFixture(),review=analyzeRecovery(f),plan={hash:hash(f.phone),text:canon(f.phone)},calls=[];
 const call=async(a,d)=>{calls.push(a);if(a==='recovery_review'){assert.equal(d.sha256,plan.hash);return review;}assert.equal(d.reviewed_diff_hash,review.diff_hash);return {state:'waiting_owner_grant'};};
 assert.deepEqual(await requestServerReview({call,plan,cursor:f.cursor}),review);
 await assert.rejects(requestReviewedGrant({call,plan,cursor:f.cursor,review,head:f.head}),/GRANT_PENDING/);
 assert.deepEqual(calls,['recovery_review','recovery_grant']);
});

test('cancel pending requires exact server proof, does not advance original cursor',async()=>{
 const x=journalFixture();await x.journal.stage(x.pending);
 const proof={state:'cancelled',run_id:x.pending.run_id,grant_id:x.pending.recovery.grant_id,source_hash:x.pending.source_hash,head_revision:x.pending.base_revision,head_hash:x.pending.base_hash};
 await assert.rejects(x.journal.cancel({pending:x.pending,proof:{...proof,run_id:'wrong'}}),/JOURNAL_CANCEL_UNVERIFIED/);
 assert(x.state()[KEYS.pending]);await x.journal.cancel({pending:x.pending,proof});assert.equal(x.state()[KEYS.pending],null);assert.equal(x.state()[KEYS.cursor].revision,18);
});

test('first ordinary finish accepts no cursor only at verified genesis',async()=>{
 const x=journalFixture();x.change(KEYS.cursor,null);
 const h={...x.f.head,revision:0};
 const p={...makePending({...x.binding,head:h,plan:x.plan,run_id:'TEST_genesis'}),captured_at:x.plan.captured_at,base_cursor_missing:true};
 const next={enabled:true,revision:1,source_sha256:p.source_hash,record_count:p.record_count,file_count:p.file_count};
 const receipt={...next,head:next,run_id:p.run_id,recovery:null};
 await assert.rejects(x.journal.stage({...p,base_revision:1}),/JOURNAL_INVALID/);
 await x.journal.stage(p);assert.equal(x.state()[KEYS.cursor],null);
 await assert.rejects(x.journal.finalize({pending:p,receipt:{...receipt,run_id:'wrong'}}),/UNVERIFIED/);
 await x.journal.finalize({pending:p,receipt});assert.equal(x.state()[KEYS.cursor].revision,1);assert.equal(x.state()[KEYS.pending],null);
});
