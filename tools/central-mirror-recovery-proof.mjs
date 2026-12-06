#!/usr/bin/env node
import {randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {buildBackup,ENTITY_STORES} from '../js/core.js';
import {prepareShadow,importStatements,sql,sha} from './lib/central-shadow.mjs';
import {prepareMirror} from '../js/central-mirror-core.js';
const out=process.argv[2];if(!out)throw Error('TEST proof path required');
const channel=randomUUID(),tokenHash=sha('TEST-recovery-token'),device='TEST-recovery-device';
const data=Object.fromEntries(ENTITY_STORES.map(s=>[s,[]]));data.customers=[{id:'TEST-c',name:'TEST original'}];
const snapshot={data,meta:[{key:'device_install_id',value:device}],attachments:[],captured_at:'2026-01-01T00:00:00.000Z'};
const backup={...buildBackup(data,device,snapshot.captured_at),coverage:{consistent_snapshot:true,attachments_included:true},attachments:[]};
const shadow=prepareShadow([backup],{channel,sourceFiles:[{sha256:sha(JSON.stringify(backup)),bytes:JSON.stringify(backup).length}]});
const p0=await prepareMirror(snapshot);
const plans=[p0];for(let i=1;i<=3;i++){const s=structuredClone(snapshot);s.captured_at='2026-01-0'+(i+1)+'T00:00:00.000Z';s.data.work_records=Array.from({length:i},(_,j)=>({id:'TEST-w'+j,quantity:j+1}));plans.push(await prepareMirror(s));}
const c=sql(channel)+'::uuid',hash=sql(tokenHash), j=v=>sql(JSON.stringify(v))+'::jsonb';
const call=(a,v,h=hash)=>'public.solo_live_mirror('+c+','+h+','+sql(a)+','+j(v)+')';
const rec=(v,h=hash)=>'public.solo_mirror_recovery_begin('+c+','+h+",'recovery_begin',"+j(v)+')';
const cancel=(v,h=hash)=>'public.solo_mirror_recovery_cancel('+c+','+h+",'recovery_cancel',"+j(v)+')';
const receipt=(id,h=hash)=>'public.solo_mirror_receipt('+c+','+h+",'receipt',"+j({run_id:id})+')';
const reject=(q,msg)=>"do $t$ begin begin "+q+"; exception when others then if sqlerrm like "+sql('%'+msg+'%')+" then return; end if; raise; end; raise exception 'TEST expected rejection'; end;$t$;\n";
const begin=(p,i,id=randomUUID())=>({id,base_revision:i,captured_at:p.captured_at,manifest:p.text,sha256:p.hash});
let q='begin;\ninsert into solo_access.devices(channel,token_hash,expires_at)values('+c+','+hash+",now()+interval '1 hour');\n";
for(const s of importStatements(shadow))q+=s.sql;
q+='select solo_central.seed_mirror('+sql(shadow.manifest.id)+'::uuid,'+sql(p0.text)+','+sql(p0.hash)+",'[]'::jsonb);\n";
for(let i=1;i<=2;i++){const p=plans[i],b=begin(p,i-1);q+='select '+call('begin',b)+';\nselect '+call('records',{id:b.id,rows:[...p.content.values()]})+';\nselect '+call('finish',{id:b.id})+';\n';}
const p=plans[3],b=begin(p,2),gid=randomUUID(),diff=sha('TEST reviewed diff');
const request={grant_id:gid,reviewed_diff_hash:diff,begin:b};
const reviewData={manifest:p.text,sha256:p.hash,cursor_revision:1,cursor_hash:plans[1].hash};
const reviewCall=(v,h=hash)=>'public.solo_mirror_recovery_review('+c+','+h+",'recovery_review',"+j(v)+')';
const lookup=(v,h=hash)=>'public.solo_mirror_recovery_grant('+c+','+h+",'recovery_grant',"+j(v)+')';
const ownerIssue=(id,digest)=>'solo_central.issue_recovery_grant('+c+','+j(reviewData)+','+digest+','+sql(id)+'::uuid)';
const insertGrant=(id,over={})=>{const v={cursor:1,cursorHash:plans[1].hash,head:2,headHash:plans[2].hash,phoneHash:p.hash,device,...over};return 'insert into solo_central.mirror_recovery_grants(id,channel,device_id,cursor_revision,cursor_hash,head_revision,head_hash,phone_hash,reviewed_diff_hash,expires_at) values('+sql(id)+'::uuid,'+c+','+sql(v.device)+','+v.cursor+','+sql(v.cursorHash)+','+v.head+','+sql(v.headHash)+','+sql(v.phoneHash)+','+sql(diff)+",now()+interval '10 minutes');\n";};
q+=insertGrant(gid);
const ownerGrant=randomUUID(),reviewDigest="("+reviewCall(reviewData)+"->>'diff_hash')";
q+="do $t$ declare v jsonb;begin v:="+reviewCall(reviewData)+";if v->>'status'<>'OWNER_REVIEW_REQUIRED' or jsonb_array_length(v->'records'->'added')<>1 or jsonb_array_length(v->'records'->'missing')<>0 then raise exception 'TEST review failed';end if;end;$t$;\n";
q+=reject('perform '+ownerIssue(randomUUID(),sql(sha('TEST wrong diff'))),'RECOVERY_CONFLICT');
q+='select '+ownerIssue(ownerGrant,reviewDigest)+';\n';
const lookupData={cursor_revision:1,cursor_hash:plans[1].hash,head_revision:2,phone_hash:p.hash,reviewed_diff_hash:diff};
const lookupApproved="public.solo_mirror_recovery_grant("+c+","+hash+",'recovery_grant',jsonb_build_object('cursor_revision',1,'cursor_hash',"+sql(plans[1].hash)+",'head_revision',2,'phone_hash',"+sql(p.hash)+",'reviewed_diff_hash',"+reviewDigest+"))";
q+="do $t$ declare v jsonb;begin v:="+lookupApproved+";if v->>'state'<>'approved' or v->'grant'->>'id'<>"+sql(ownerGrant)+" then raise exception 'TEST grant lookup failed';end if;end;$t$;\n";
q+="do $t$ begin if "+lookup({...lookupData,phone_hash:sha('TEST wrong phone')})+"->>'state'<>'waiting_owner_grant' then raise exception 'TEST unrelated grant exposed';end if;end;$t$;\n";


const bad=randomUUID();q+=insertGrant(bad,{cursorHash:sha('TEST wrong receipt')});
const wrong=randomUUID();q+=insertGrant(wrong,{device:'TEST wrong device'});
q+='set local role service_role;\n';
q+=reject('perform '+ownerIssue(randomUUID(),reviewDigest),'permission denied');
q+=reject('perform '+reviewCall(reviewData,sql(sha('TEST wrong token'))),'Access denied');
q+=reject('perform '+reviewCall({...reviewData,cursor_hash:sha('TEST wrong lineage')}),'RECOVERY_LINEAGE');
q+=reject('perform '+rec(request,sql(sha('TEST invalid token'))),'Access denied');
q+=reject('perform '+rec({...request,grant_id:bad}),'RECOVERY_LINEAGE');
q+=reject('perform '+rec({...request,grant_id:wrong}),'RECOVERY_CONFLICT');
q+=reject('perform '+rec({...request,reviewed_diff_hash:sha('TEST other diff')}),'RECOVERY_CONFLICT');
q+=reject('perform '+rec({...request,begin:{...b,sha256:plans[2].hash}}),'RECOVERY_CONFLICT');
q+=reject(insertGrant(randomUUID()).trim().replace(/;$/,''),'permission denied');
q+=reject('perform '+receipt(b.id),'Receipt unavailable');

const cancelRun=randomUUID(),cancelReq={run_id:cancelRun,grant_id:ownerGrant,source_hash:p.hash};
q+='select '+cancel(cancelReq)+';\nselect '+cancel(cancelReq)+';\n';
q+=reject('perform '+rec({...request,grant_id:ownerGrant,begin:{...b,id:cancelRun}}),'RECOVERY_CONFLICT');
q+='select '+rec(request)+';\nselect '+rec(request)+';\n';
q+=reject('perform '+rec({...request,begin:{...b,id:randomUUID()}}),'RECOVERY_CONFLICT');
q+=reject('perform '+call('finish',{id:b.id}),'Incomplete records');
q+='select '+call('records',{id:b.id,rows:[...p.content.values()]})+';\nselect '+call('finish',{id:b.id})+';\nselect '+call('finish',{id:b.id})+';\n';
q+=reject('perform '+rec(request),'RECOVERY_CONFLICT');
q+=reject('perform '+cancel({run_id:b.id,grant_id:gid,source_hash:p.hash}),'RECOVERY_ALREADY_COMMITTED');
q+="do $t$ declare r jsonb; begin r:="+receipt(b.id)+"; if (r->>'revision')::int<>3 or r->>'run_id'<>"+sql(b.id)+" or r->'head'->>'source_sha256'<>"+sql(p.hash)+" or r->'recovery'->>'grant_id'<>"+sql(gid)+" or (r->'recovery'->>'cursor_revision')::int<>1 then raise exception 'TEST wrong receipt proof';end if;end;$t$;\n";
q+=reject('perform '+receipt(randomUUID()),'Receipt unavailable');
q+=reject('perform '+receipt(b.id,sql(sha('TEST invalid token'))),'Receipt unavailable');

q+='reset role;\n';
q+="do $t$ begin if (select revision from solo_central.mirror_heads where channel="+c+")<>3 or (select count(*) from solo_central.mirror_rows where channel="+c+")<>4 or (select count(*) from solo_central.mirror_events where channel="+c+")<>3 or (select run_id from solo_central.mirror_recovery_grants where id="+sql(gid)+"::uuid) is distinct from "+sql(b.id)+"::uuid then raise exception 'TEST incorrect final state';end if;end;$t$;\n";
for(const role of ['anon','authenticated']){q+='set local role '+role+';\n'+reject('perform '+rec(request),'permission denied')+reject('perform '+receipt(b.id),'permission denied')+'reset role;\n';}
q+='update solo_access.devices set enabled=false where channel='+c+';\nset local role service_role;\n'+reject('perform '+rec(request),'Access denied')+reject('perform '+receipt(b.id),'Receipt unavailable')+'reset role;\nrollback;\n';
q+="select 'PASS recovery grant: historical lineage, exact head/source, role denial, replay, atomic finish, revocation and rollback' as result;\n";
await writeFile(out,q,{mode:0o600});
