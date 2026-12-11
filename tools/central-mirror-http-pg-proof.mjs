#!/usr/bin/env node
// TEST ONLY. HTTP -> exact candidate Edge entrypoint -> local RPC bridge -> real PostgreSQL.
// This bridge is NOT PostgREST and is not a hosted Supabase proof. No deploy or production access.
import assert from 'node:assert/strict';
import http from 'node:http';
import {Readable} from 'node:stream';
import {spawnSync} from 'node:child_process';
import {randomUUID,randomBytes,createHash} from 'node:crypto';

const testUrl='postgresql://postgres:TEST-only-central-151@pg:5432/postgres';
if(process.env.GITHUB_ACTIONS!=='true'||process.env.CENTRAL_TEST_DB_URL!==testUrl||process.env.SOLO_HTTP_PG_TEST!=='1') {
  console.error('REFUSED: disposable GitHub Actions PostgreSQL service only');
  process.exit(2);
}
const {buildBackup,ENTITY_STORES}=await import('../js/core.js');
const {prepareShadow,importStatements,sql,sha}=await import('./lib/central-shadow.mjs');
const {prepareMirror}=await import('../js/central-mirror-core.js');
const origin='https://tahirtoprak976-sketch.github.io';
const testKey='TEST-only-local-RPC-bridge';
const token=()=>randomBytes(32).toString('base64url');
const hash=s=>createHash('sha256').update(s).digest('hex');
const j=v=>sql(JSON.stringify(v))+'::jsonb';
const uuid=v=>sql(v)+'::uuid';
const roles=new Set(['postgres','service_role','anon','authenticated']);
const routes={status:'solo_live_mirror',begin:'solo_live_mirror',records:'solo_live_mirror',file:'solo_live_mirror',finish:'solo_live_mirror',confirm:'solo_mirror_confirm',receipt:'solo_mirror_receipt',recovery_review:'solo_mirror_recovery_review',recovery_grant:'solo_mirror_recovery_grant',recovery_begin:'solo_mirror_recovery_begin',recovery_cancel:'solo_mirror_recovery_cancel'};
const allowed=new Set(Object.values(routes));
function pg(statement,role='postgres'){
  assert(roles.has(role));
  const r=spawnSync('psql',['-X','-qAt','--dbname',testUrl,'--set','ON_ERROR_STOP=1','--set','VERBOSITY=verbose','--file','-'],{
    input:`begin; set local statement_timeout='8s'; set local role ${role};\n${statement}\ncommit;\n`,
    encoding:'utf8',timeout:12000,maxBuffer:4*1024*1024,
    env:{PATH:process.env.PATH,LANG:'C.UTF-8',PGCONNECT_TIMEOUT:'3'}
  });
  if(r.error)throw Error('TEST psql unavailable or timed out');
  if(r.status!==0){
    const m=r.stderr.match(/ERROR:\s+([0-9A-Z]{5}):\s*([^\r\n]*)/);
    if(!m)throw Error('TEST unexpected psql failure');
    return {ok:false,code:m[1],message:m[2]};
  }
  return {ok:true,value:r.stdout.trim()};
}
function query(statement,role='postgres'){
  const r=pg(statement,role);if(!r.ok)throw Error('TEST SQL failed: '+r.code);return r.value;
}
function jsonQuery(statement,role='postgres'){return JSON.parse(query(statement,role));}
function expr(name,channel,bearer,action,data){
  assert(allowed.has(name));
  return `public.${name}(${uuid(channel)},${sql(hash(bearer))},${sql(action)},${j(data)})`;
}
const fixtures=[];
const fileBytes=Buffer.alloc(196613);for(let i=0;i<fileBytes.length;i++)fileBytes[i]=i%251;
async function seed(label){
  const channel=randomUUID(),bearer=token(),device='TEST-HTTP-'+label;
  const data=Object.fromEntries(ENTITY_STORES.map(s=>[s,[]]));
  data.customers=[{id:'TEST-c',name:'TEST original',amount:12.34}];
  const snap={data,meta:[{key:'device_install_id',value:device}],attachments:[],captured_at:'2026-01-01T00:00:00.000Z'};
  const backup={...buildBackup(data,device,snap.captured_at),coverage:{consistent_snapshot:true,attachments_included:true},attachments:[]};
  const shadow=prepareShadow([backup],{channel,sourceFiles:[{sha256:sha(JSON.stringify(backup)),bytes:JSON.stringify(backup).length}]});
  const base=await prepareMirror(snap);
  const stmts=[...importStatements(shadow)].map(s=>s.sql).join('\n');
  query(`insert into solo_access.devices(channel,token_hash,expires_at) values(${uuid(channel)},${sql(hash(bearer))},now()+interval '1 hour');\n${stmts}\nselect solo_central.seed_mirror(${uuid(shadow.manifest.id)},${sql(base.text)},${sql(base.hash)},'[]'::jsonb);`);
  const plans=[base];
  for(let i=1;i<=3;i++){
    const next=structuredClone(snap);
    next.captured_at=`2026-01-0${i+1}T00:00:00.000Z`;
    next.data.work_records=Array.from({length:i},(_,k)=>({id:'TEST-w'+k,quantity:k+1,amount:98.76,date:'2026-01-02'}));
    if(i>=2)next.attachments=[{id:'TEST-HTTP-file',record_type:'work',record_id:'TEST-w0',name:'TEST-HTTP.bin',size:fileBytes.length,type:'application/octet-stream',blob:new Blob([fileBytes])}];
    plans.push(await prepareMirror(next));
  }
  const f={channel,bearer,plans};fixtures.push(f);return f;
}
// Fail before fixture writes if the database is not the empty disposable service.
assert.equal(query('select count(*) from solo_access.devices;'),'0');
assert.equal(query('select count(*) from solo_central.mirror_heads;'),'0');
const a=await seed('A'),b=await seed('B');
let handler,bridgeCalls=0;
let loseFinishRun=null;
const servers=[];
async function listen(fn){
  const s=http.createServer(fn);servers.push(s);
  await new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',resolve);});
  return `http://127.0.0.1:${s.address().port}`;
}
function sendJson(res,status,value){res.writeHead(status,{'content-type':'application/json','connection':'close'});res.end(JSON.stringify(value));}
let passed=0;
async function check(name,fn){await fn();console.log('PASS '+name);passed++;}
try{
  const rpcUrl=await listen(async(req,res)=>{
    try{
      bridgeCalls++;
      assert.equal(req.method,'POST');assert.equal(req.headers.authorization,'Bearer '+testKey);assert.equal(req.headers.apikey,testKey);
      const name=req.url?.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1];assert(allowed.has(name));
      let raw='';for await(const c of req)raw+=c;assert(raw.length<1200000);
      const x=JSON.parse(raw);assert.deepEqual(Object.keys(x).sort(),['p_action','p_channel','p_data','p_token_hash']);
      assert.equal(name,routes[x.p_action]);assert(fixtures.some(f=>f.channel===x.p_channel));
      assert.match(x.p_token_hash,/^[a-f0-9]{64}$/);
      const statement=`select public.${name}(${uuid(x.p_channel)},${sql(x.p_token_hash)},${sql(x.p_action)},${j(x.p_data)});`;
      const r=pg(statement,'service_role');
      if(!r.ok)return sendJson(res,r.code==='28000'?403:400,{code:r.code,message:r.message});
      if(x.p_action==='finish'&&x.p_data.id===loseFinishRun){loseFinishRun=null;res.destroy();return;}
      sendJson(res,200,JSON.parse(r.value));
    }catch{sendJson(res,500,{code:'XX000',message:'TEST bridge failure'});}
  });
  // Execute exact Edge entrypoint, substituting only the Deno hosting environment.
  globalThis.Deno={env:{get:n=>n==='SUPABASE_URL'?rpcUrl:n==='SUPABASE_SERVICE_ROLE_KEY'?testKey:undefined},serve:h=>{handler=h}};
  await import('../infrastructure/solo-mcp/recovery-index.draft.ts');assert.equal(typeof handler,'function');
  const edge=await listen(async(req,res)=>{
    try{
      const request=new Request('http://127.0.0.1'+req.url,{method:req.method,headers:req.headers,...(['GET','HEAD'].includes(req.method)?{}:{body:Readable.toWeb(req),duplex:'half'})});
      const response=await handler(request);
      res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
    }catch{sendJson(res,500,{error:'TEST edge failure'});}
  });
  async function send(f,action,data={},opts={}){
    const response=await fetch(edge,{method:'POST',headers:{'content-type':'application/json','connection':'close',origin:opts.origin??origin,authorization:'Bearer '+(opts.bearer??f.bearer)},body:JSON.stringify({channel:opts.channel??f.channel,action,data}),signal:AbortSignal.timeout(16000)});
    assert.equal(response.headers.get('cache-control'),'no-store');
    const value=await response.json();return {status:response.status,value};
  }
  async function ok(f,action,data={}){const r=await send(f,action,data);assert.equal(r.status,200,action);assert.equal(r.value.ok,true);return r.value.result;}
  async function deny(f,action,data,status,error,opts={}){const r=await send(f,action,data,opts);assert.equal(r.status,status,action);assert.deepEqual(r.value,{error});}
  const begin=(p,revision,id=randomUUID())=>({id,base_revision:revision,captured_at:p.captured_at,manifest:p.text,sha256:p.hash});
  const head=async(f,rev,p)=>{const h=await ok(f,'status');assert.equal(h.revision,rev);assert.equal(h.source_sha256,p.hash);};
  await check('HTTP status and unchanged-source confirm',async()=>{
    await head(a,0,a.plans[0]);await ok(a,'confirm',{revision:0,sha256:a.plans[0].hash,captured_at:'2026-01-01T01:00:00.000Z'});await head(a,0,a.plans[0]);
  });
  await check('wrong origin and grant mint route blocked before SQL',async()=>{
    const n=bridgeCalls;await deny(a,'status',{},403,'Origin denied',{origin:'https://example.invalid'});
    await deny(a,'issue_recovery_grant',{},400,'Invalid request');assert.equal(bridgeCalls,n);
  });
  await check('valid-format wrong bearer and cross-channel denial by SQL',async()=>{
    await deny(a,'status',{},401,'Access denied',{bearer:token()});await deny(a,'status',{},401,'Access denied',{channel:b.channel});
  });
  await check('SQL role denial and owner-only grant issuance',async()=>{
    for(const role of ['anon','authenticated']){
      const r=pg(`select ${expr(routes.status,a.channel,a.bearer,'status',{})};`,role);assert.equal(r.code,'42501');
    }
    const r=pg(`select solo_central.issue_recovery_grant(${uuid(a.channel)},'{}'::jsonb,'TEST',${uuid(randomUUID())});`,'service_role');assert.equal(r.code,'42501');
  });
  await check('normal finish missing rows, replay and committed receipt',async()=>{
    const p=a.plans[1],x=begin(p,0);await ok(a,'begin',x);await deny(a,'finish',{id:x.id},409,'Incomplete records');await head(a,0,a.plans[0]);
    await ok(a,'records',{id:x.id,rows:[...p.content.values()]});await ok(a,'finish',{id:x.id});await ok(a,'finish',{id:x.id});
    const rec=await ok(a,'receipt',{run_id:x.id});assert.equal(rec.run_id,x.id);assert.equal(rec.revision,1);assert.equal(rec.source_sha256,p.hash);assert.equal(rec.recovery,null);
  });
  await check('multipart file replay, lost HTTP finish response and exact receipt',async()=>{
    const p=a.plans[2],x=begin(p,1);await ok(a,'begin',x);await ok(a,'records',{id:x.id,rows:[...p.content.values()]});
    await deny(a,'finish',{id:x.id},409,'Incomplete file');await head(a,1,a.plans[1]);
    for(let part=0;part<2;part++){const bytes=fileBytes.subarray(part*196608,(part+1)*196608),data={id:x.id,file_id:'TEST-HTTP-file',part,base64:bytes.toString('base64'),sha256:sha(bytes)};await ok(a,'file',data);await ok(a,'file',data);}
    loseFinishRun=x.id;
    await deny(a,'finish',{id:x.id},400,'Invalid request or service unavailable');
    const rec=await ok(a,'receipt',{run_id:x.id});assert.equal(rec.revision,2);assert.equal(rec.source_sha256,p.hash);
    await ok(a,'finish',{id:x.id});assert.equal(query(`select count(*) from solo_central.mirror_events where channel=${uuid(a.channel)};`),'2');
    await deny(b,'receipt',{run_id:x.id},401,'Access denied');
  });
  const p=a.plans[3],reviewData={manifest:p.text,sha256:p.hash,cursor_revision:1,cursor_hash:a.plans[1].hash};
  let review,grantId,request;
  function issue(id=randomUUID()){
    query(`select solo_central.issue_recovery_grant(${uuid(a.channel)},${j(reviewData)},${sql(review.diff_hash)},${uuid(id)});`);return id;
  }
  const lookupData=()=>({cursor_revision:1,cursor_hash:a.plans[1].hash,head_revision:2,phone_hash:p.hash,reviewed_diff_hash:review.diff_hash});
  await check('server preflight, exact grant lookup and absent approval',async()=>{
    review=await ok(a,'recovery_review',reviewData);assert.equal(review.status,'OWNER_REVIEW_REQUIRED');assert.equal(review.records.added.length,1);assert.equal(review.records.missing.length,0);
    assert.equal((await ok(a,'recovery_grant',lookupData())).state,'waiting_owner_grant');
    await deny(a,'recovery_begin',{grant_id:randomUUID(),reviewed_diff_hash:review.diff_hash,begin:begin(p,2)},409,'RECOVERY_CONFLICT');
    grantId=issue();const g=await ok(a,'recovery_grant',lookupData());assert.equal(g.state,'approved');assert.equal(g.grant.id,grantId);
    assert.equal((await ok(a,'recovery_grant',{...lookupData(),phone_hash:sha('TEST wrong source')})).state,'waiting_owner_grant');
  });
  await check('exact cancellation, idempotency and cancelled grant blocked',async()=>{
    const x=begin(p,2),c={run_id:x.id,grant_id:grantId,source_hash:p.hash};
    await ok(a,'recovery_cancel',c);await ok(a,'recovery_cancel',c);
    await deny(a,'recovery_begin',{grant_id:grantId,reviewed_diff_hash:review.diff_hash,begin:x},409,'RECOVERY_CONFLICT');await head(a,2,a.plans[2]);
  });
  await check('expired grant, wrong source and wrong review blocked',async()=>{
    const expired=issue();query(`update solo_central.mirror_recovery_grants set approved_at=now()-interval '20 minutes',expires_at=now()-interval '10 minutes' where id=${uuid(expired)};`);
    await deny(a,'recovery_begin',{grant_id:expired,reviewed_diff_hash:review.diff_hash,begin:begin(p,2)},409,'RECOVERY_CONFLICT');
    grantId=issue();request={grant_id:grantId,reviewed_diff_hash:review.diff_hash,begin:begin(p,2)};
    await deny(a,'recovery_begin',{...request,reviewed_diff_hash:sha('TEST wrong review')},409,'RECOVERY_CONFLICT');
    await deny(a,'recovery_begin',{...request,begin:{...request.begin,sha256:a.plans[2].hash}},409,'RECOVERY_CONFLICT');
    await head(a,2,a.plans[2]);
  });
  await check('authorized recovery and lost reply; same run cannot duplicate',async()=>{
    const x=request.begin;await ok(a,'recovery_begin',request);await ok(a,'recovery_begin',request);
    await deny(a,'recovery_begin',{...request,begin:{...x,id:randomUUID()}},409,'RECOVERY_CONFLICT');
    await ok(a,'records',{id:x.id,rows:[...p.content.values()]});loseFinishRun=x.id;
    await deny(a,'finish',{id:x.id},400,'Invalid request or service unavailable');
    const rec=await ok(a,'receipt',{run_id:x.id});assert.equal(rec.revision,3);assert.equal(rec.run_id,x.id);assert.equal(rec.head.source_sha256,p.hash);assert.equal(rec.recovery.grant_id,grantId);assert.equal(rec.recovery.cursor_revision,1);
    await deny(a,'recovery_cancel',{run_id:x.id,grant_id:grantId,source_hash:p.hash},409,'RECOVERY_ALREADY_COMMITTED');
  });
  await check('financial/source hashes, event count and unrelated channel preserved',async()=>{
    await head(a,3,p);await head(b,0,b.plans[0]);
    const count=role=>query(`select count(*) from solo_central.mirror_events where channel=${uuid(role.channel)};`);
    assert.equal(count(a),'3');assert.equal(count(b),'0');
    const rows=jsonQuery(`select jsonb_agg(jsonb_build_object('store',store_name,'id',entity_id,'sha256',sha256) order by store_name,entity_id) from solo_central.mirror_rows where channel=${uuid(a.channel)};`);
    const order=x=>JSON.stringify([x.store,x.id]);const sorted=x=>[...x].sort((a,b)=>order(a).localeCompare(order(b)));
    assert.deepEqual(sorted(rows),sorted(p.manifest.records));
    const amounts=jsonQuery(`select jsonb_agg(b.payload->'amount' order by r.entity_id) from solo_central.mirror_rows r join solo_central.mirror_record_blobs b using(channel,sha256) where r.channel=${uuid(a.channel)} and r.store_name='work_records';`);
    assert.deepEqual(amounts,[98.76,98.76,98.76]);
    assert.equal(query(`select encode(sha256(content),'hex') from solo_central.mirror_file_blobs where channel=${uuid(a.channel)};`),sha(fileBytes));
    assert.equal(query(`select count(*) from solo_central.mirror_files where channel=${uuid(a.channel)};`),'1');
  });
  await check('revoked and expired devices fail closed',async()=>{
    query(`update solo_access.devices set enabled=false where channel=${uuid(a.channel)}; update solo_access.devices set expires_at=now()-interval '1 minute' where channel=${uuid(b.channel)};`);
    await deny(a,'status',{},401,'Access denied');await deny(a,'receipt',{run_id:request.begin.id},401,'Access denied');await deny(b,'status',{},401,'Access denied');
  });
  console.log(`RESULT ${passed} PASS groups; PostgreSQL-backed HTTP bridge (NOT hosted Supabase or real phone)`);
}finally{
  for(const s of servers){s.closeAllConnections();s.close();}
  delete globalThis.Deno;
}
// Synthetic records intentionally remain only in the disposable CI service, destroyed with job.
