import * as db from './db.js';
import {transaction} from './enterprise-db.js';
import {backupBeforeHistoryImport} from './backup.js';
import {stableStringify} from './core.js';
import {readInvoicedWork,decodeInvoiceFile,invoicedWorkPlan,INVOICED_STORES} from './invoiced-work-core.js';
export async function commitInvoicedWork(value,channel,{canWrite=()=>false}={}){
 const p=readInvoicedWork(value);const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(stableStringify(p))))].map(x=>x.toString(16).padStart(2,'0')).join('');const key='remote-approved:'+channel+':'+p.id;
 const consent=data=>{const a=data.meta.find(m=>m.key==='remote_approved_authority')?.value;if(!canWrite()||!a?.enabled||a.channel!==channel||a.invoice_enabled!==true)throw Error('Fatura ve ek aktarımı izni veya oturum kapalı');};
 const previous=data=>{const old=data.meta.find(m=>m.key===key)?.value;if(old&&old.digest!==digest)throw Object.assign(Error('Aynı paket farklı içerik taşıyor'),{code:'OP_CONFLICT'});return old;};
 const data=Object.fromEntries(await Promise.all(INVOICED_STORES.map(async s=>[s,await db.getAll(s)])));consent(data);const old=previous(data);if(old)return {...old,replayed:true};
 const file=await decodeInvoiceFile(p);invoicedWorkPlan(p,data,file);await backupBeforeHistoryImport(db);
 return transaction(INVOICED_STORES,(current,t)=>{consent(current);const old=previous(current);if(old)return {...old,replayed:true};const plan=invoicedWorkPlan(p,current,file);
 for(const [store,rows]of Object.entries(plan.writes))for(const r of rows){if(store==='work_records'&&plan.existing_work)t.put(store,r);else t.add(store,r);}
 const result={id:p.id,channel,digest,at:new Date().toISOString(),status:'saved',works:plan.existing_work?0:1,matched_works:plan.existing_work?1:0,fuels:0,cards:plan.writes.customers.length,documents:1,attachments:1,invoices:1,amount:p.invoice.total,invoice_no:p.invoice.number,record_ids:[...plan.writes.work_records,...plan.writes.documents].map(r=>r.id)};t.put('meta',{key,value:result});return result;});
}

export async function setRemoteInvoiceEnabled(enabled){
 if(typeof enabled!=='boolean')throw Error('İzin geçersiz');
 return transaction(['meta'],(data,t)=>{const a=data.meta.find(m=>m.key==='remote_approved_authority')?.value;if(!a?.enabled)throw Error('Önce aktarım bağlantısını açın');t.put('meta',{key:'remote_approved_authority',value:{...a,invoice_enabled:enabled,invoice_at:new Date().toISOString()}});});
}
