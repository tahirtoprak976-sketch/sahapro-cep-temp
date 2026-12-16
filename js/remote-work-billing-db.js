import * as db from './db.js';
import {transaction} from './enterprise-db.js';
import {backupBeforeHistoryImport} from './backup.js';
import {stableStringify} from './core.js';
import {readRemoteBilling,remoteBillingPlan,REMOTE_BILLING_STORES} from './remote-work-billing-core.js';
export async function commitRemoteBilling(value,channel,{canWrite=()=>false}={}){
 const p=readRemoteBilling(value),digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(stableStringify(p))))].map(x=>x.toString(16).padStart(2,'0')).join(''),key='remote-approved:'+channel+':'+p.id;
 const permit=data=>{const a=data.meta.find(m=>m.key==='remote_approved_authority')?.value;if(!canWrite()||!a?.enabled||a.channel!==channel||a.billing_enabled!==true)throw Error('Ek müşteri bedeli izni veya oturum kapalı');};
 const prior=data=>{const r=data.meta.find(m=>m.key===key)?.value;if(r&&r.digest!==digest)throw Object.assign(Error('Aynı paket farklı içerikle gönderilmiş'),{code:'OP_CONFLICT'});return r;};
 const data=Object.fromEntries(await Promise.all(REMOTE_BILLING_STORES.map(async s=>[s,await db.getAll(s)])));permit(data);const old=prior(data);if(old)return {...old,replayed:true};remoteBillingPlan(p,data);await backupBeforeHistoryImport(db);
 return transaction(REMOTE_BILLING_STORES,(current,t)=>{permit(current);const old=prior(current);if(old)return {...old,replayed:true};const plan=remoteBillingPlan(p,current);for(const row of plan.writes)t.add('work_records',row);
 const result={id:p.id,channel,digest,at:new Date().toISOString(),status:'saved',works:0,physical_trips:0,billing_rows:plan.writes.length,reused_billing_rows:plan.reused.length,fuels:0,cards:0,record_ids:plan.writes.map(w=>w.id)};t.put('meta',{key,value:result});return result;},{action:'work_billing'});
}
export async function setRemoteBillingEnabled(enabled){if(typeof enabled!=='boolean')throw Error('İzin geçersiz');return transaction(['meta'],(data,t)=>{const a=data.meta.find(m=>m.key==='remote_approved_authority')?.value;if(!a?.enabled)throw Error('Önce aktarım bağlantısını açın');t.put('meta',{key:'remote_approved_authority',value:{...a,billing_enabled:enabled,billing_at:new Date().toISOString()}});});}
