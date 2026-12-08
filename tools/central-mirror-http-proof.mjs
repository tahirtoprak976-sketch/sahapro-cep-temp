// Synthetic localhost-only HTTP -> real PostgreSQL proof. Never uses deployed project.
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {buildBackup,ENTITY_STORES} from '../js/core.js';
import {prepareShadow,importStatements,sql,sha} from './lib/central-shadow.mjs';
import {prepareMirror,publishMirror} from '../js/central-mirror-core.js';
import {makeHandler} from '../infrastructure/solo-mcp/recovery-handler.draft.mjs';
import {rpcName} from '../infrastructure/solo-mcp/recovery-route.mjs';
const DB='postgresql://postgres:TEST-only-central-151@pg:5432/postgres';
assert.equal(process.env.CENTRAL_TEST_DB_URL,DB,'refuse non-disposable database');
const channel=randomUUID(),device='TEST-http-device',token=randomBytes(32).toString('base64url'),tokenHash=sha(token);
const c=sql(channel)+'::uuid',j=v=>sql(JSON.stringify(v))+'::jsonb';
function query(q,role){return execFileSync('psql',[DB,'-X','-qAt','--set=ON_ERROR_STOP=1','--set=VERBOSITY=verbose'],{input:(role?'set role '+role+';\n':'')+q,encoding:'utf8',stdio:['pipe','pipe','pipe'],maxBuffer:4*1024*1024}).trim();}
const data=Object.fromEntries(ENTITY_STORES.map(s=>[s,[]]));data.customers=[{id:'TEST-c',name:'TEST original'}];
const snapshot={data,meta:[{key:'device_install_id',value:device}],attachments:[],captured_at:'2026-01-01T00:00:00.000Z'};
const backup={...buildBackup(data,device,snapshot.captured_at),coverage:{consistent_snapshot:true,attachments_included:true},attachments:[]};
const shadow=prepareShadow([backup],{channel,sourceFiles:[{sha256:sha(JSON.stringify(backup)),bytes:JSON.stringify(backup).length}]});
const p0=await prepareMirror(snapshot),plans=[p0];
for(let i=1;i<=3;i++){const s=structuredClone(snapshot);s.captured_at='2026-01-0'+(i+1)+'T00:00:00.000Z';s.data.work_records=Array.from({length:i},(_,k)=>({id:'TEST-w'+k,quantity:k+1}));if(i===3){const blob=new Blob([new Uint8Array(200001).fill(53)]);s.attachments=[{id:'TEST-f',record_type:'work',record_id:'TEST-w2',name:'TEST.bin',size:blob.size,type:'application/octet-stream',blob}];}plans.push(await prepareMirror(s));}
query('insert into solo_access.devices(channel,token_hash,expires_at) values('+c+','+sql(tokenHash)+",now()+interval '1 hour');\n"+[...importStatements(shadow)].map(x=>x.sql).join('\n')+'\nselect solo_central.seed_mirror('+sql(shadow.manifest.id)+'::uuid,'+sql(p0.text)+','+sql(p0.hash)+",'[]'::jsonb);");
const handler=makeHandler({rpc:async a=>{
 try{const out=query('select public.'+rpcName(a.p_action)+'('+sql(a.p_channel)+'::uuid,'+sql(a.p_token_hash)+','+sql(a.p_action)+','+j(a.p_data)+');','service_role');return {ok:true,value:JSON.parse(out)};}
 catch(e){const msg=String(e.stderr??'');const m=msg.match(/ERROR:\s+([A-Z0-9]{5}):\s+([^\n]+)/);return {ok:false,code:m?.[1],message:m?.[2]?.trim()};}
}});
const server=createServer(async(req,res)=>{
 try{const chunks=[];for await(const chunk of req)chunks.push(chunk);const response=await handler(new Request('http://127.0.0.1/test',{method:req.method,headers:req.headers,...(req.method==='POST'?{body:Buffer.concat(chunks)}:{})}));res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));}
 catch{res.writeHead(500);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+server.address().port;
async function request(action,data={},bearer=token,ch=channel){const r=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+bearer,'Content-Type':'application/json',Origin:'https://tahirtoprak976-sketch.github.io'},body:JSON.stringify({channel:ch,action,data})});return {status:r.status,body:await r.json()};}
async function call(action,data){const r=await request(action,data);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.ok,true);return r.body.result;}
try{
 const preflight=await fetch(url,{method:'OPTIONS',headers:{Origin:'https://tahirtoprak976-sketch.github.io'}});assert.equal(preflight.status,204);assert.equal(preflight.headers.get('access-control-allow-origin'),'https://tahirtoprak976-sketch.github.io');
 assert.equal((await fetch(url,{method:'GET'})).status,405);
 assert.equal((await request('status',{},'A'.repeat(43))).status,401);
 assert.equal((await request('status',{},token,randomUUID())).status,401);
 assert.equal((await request('issue_recovery_grant',{})).status,400);
 for(let i=1;i<=2;i++){const h=await call('status',{});assert.equal(h.revision,i-1);await publishMirror(plans[i],h,call);}
 const head=await call('status',{}),p=plans[3],reviewData={manifest:p.text,sha256:p.hash,cursor_revision:1,cursor_hash:plans[1].hash};
 const review=await call('recovery_review',reviewData);
 assert.equal(review.status,'OWNER_REVIEW_REQUIRED');assert.equal(review.records.added.length,1);assert.equal(review.files.added.length,1);
 const lookup={cursor_revision:1,cursor_hash:plans[1].hash,head_revision:2,phone_hash:p.hash,reviewed_diff_hash:review.diff_hash};
 assert.equal((await call('recovery_grant',lookup)).state,'waiting_owner_grant');
 const id=randomUUID(),issue='select solo_central.issue_recovery_grant('+c+','+j(reviewData)+','+sql(review.diff_hash)+','+sql(id)+'::uuid);';
 assert.throws(()=>query(issue,'service_role'));
 query(issue);
 const approved=await call('recovery_grant',lookup);assert.equal(approved.grant.id,id);
 const run=randomUUID(),begin={id:run,base_revision:2,captured_at:p.captured_at,manifest:p.text,sha256:p.hash};
 assert.equal((await request('recovery_begin',{grant_id:id,reviewed_diff_hash:'f'.repeat(64),begin})).status,409);
 assert.equal((await request('receipt',{run_id:run})).status,401);
 await publishMirror(p,head,(a,d)=>a==='begin'?call('recovery_begin',{grant_id:id,reviewed_diff_hash:review.diff_hash,begin:d}):call(a,d),{id:run});
 const proof=await call('receipt',{run_id:run});assert.equal(proof.run_id,run);assert.equal(proof.head.revision,3);assert.equal(proof.source_sha256,p.hash);assert.equal(proof.recovery.grant_id,id);
 assert.equal((await request('recovery_cancel',{run_id:run,grant_id:id,source_hash:p.hash})).status,409);
 assert.equal(query('select encode(sha256(content),\'hex\') from solo_central.mirror_file_blobs where channel='+c+';'),p.manifest.files[0].sha256);
 query('update solo_access.devices set enabled=false where channel='+c+';');
 assert.equal((await request('receipt',{run_id:run})).status,401);
 console.log('PASS HTTP + PostgreSQL: token isolation, exact owner review/grant, record and binary delta, receipt, committed cancellation refusal, revocation');
}finally{await new Promise(resolve=>server.close(resolve));}
