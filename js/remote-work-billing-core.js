// Separately authorized secondary customer fees; parent physical scope is evidence.
import {stableStringify,isActive} from './core.js';
import {billingScope,billingStamp,createBillingPlan} from './work-billing-core.js';
import {isBillingOnly} from './work-role.js';
export const REMOTE_BILLING_FORMAT='SAHAPRO_REMOTE_WORK_BILLING_V1';
export const REMOTE_BILLING_STORES=['work_records','customers','sites','vehicles','hakedis','slips','cash_records','dump_entries','payables','cost_allocations','expense_records','maintenance_records','fuel_records','meta'];
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const id=s=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=120;
const fail=m=>{throw Error(m);};
export function readRemoteBilling(p,{now=Date.now()}={}){
 if(!exact(p,['format','id','approved','rows'])||p.format!==REMOTE_BILLING_FORMAT||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(p.id))fail('Ek müşteri bedeli paket biçimi geçersiz');
 const a=p.approved;if(!exact(a,['confirmed','at','summary'])||a.confirmed!==true||typeof a.summary!=='string'||!a.summary.trim()||a.summary.length>2000||!Number.isFinite(Date.parse(a.at))||new Date(a.at).toISOString()!==a.at||Date.parse(a.at)>now+300000||now-Date.parse(a.at)>7*86400000)fail('Ek müşteri bedeli için güncel açık onay gerekli');
 if(!Array.isArray(p.rows)||!p.rows.length||p.rows.length>50)fail('Ek bedel satır sayısı geçersiz');const seen=new Set();
 const keys=Object.keys(billingScope({}));
 for(const r of p.rows){if(!exact(r,['source','customer_id','site_id','unit_price','kdv_rate','kdv_included','description'])||!exact(r.source,keys)||!id(r.source.id)||!id(r.customer_id)||(r.site_id!==null&&!id(r.site_id))||typeof r.description!=='string'||!r.description.trim()||r.description.length>2000||typeof r.kdv_included!=='boolean'||[r.unit_price,r.kdv_rate].some(n=>typeof n!=='number'||!Number.isFinite(n)||n<0)||r.kdv_rate>100||!Number.isSafeInteger(Math.round(r.unit_price*100)))fail('Kaynak kapsamı veya bedel alanları geçersiz');const pair=r.source.id+'|'+r.customer_id;if(seen.has(pair))fail('Aynı fiziksel kaynak/müşteri tekrarlı');seen.add(pair);}
 return structuredClone(p);
}
export function remoteBillingPlan(value,data,options={}){
 const p=readRemoteBilling(value,options),work=[...(data.work_records||[])],writes=[],reused=[];
 for(const r of p.rows){const parent=work.find(w=>w.id===r.source.id&&isActive(w));if(!parent||stableStringify(billingScope(parent))!==stableStringify(r.source))fail('Fiziksel kaynak değişmiş veya silinmiş; ek bedel yazılmadı');
  // A previously separate legacy customer fee must be linked explicitly, not billed twice.
  if(work.some(w=>isActive(w)&&!isBillingOnly(w)&&w.customer_id===r.customer_id&&['date','vehicle_id'].every(k=>(w[k]??null)===(parent[k]??null))&&(!w.personnel_id||!parent.personnel_id||w.personnel_id===parent.personnel_id)))fail('Aynı kapsamda mevcut müşteri kaydı var; ikinci bedel yerine mevcut kaydı inceleyin');
  const plan=createBillingPlan({...data,work_records:work},{...r,physical_work_id:parent.id,source_stamp:billingStamp(parent)});
  if(plan.existing)reused.push(plan.existing.id);else{work.push(plan.record);writes.push(plan.record);}
 }
 return {writes,reused};
}
