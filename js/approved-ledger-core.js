// Locally confirmed cash flows linked to saved work. Never create or reprice a job.
import {newRecord,isActive,normKey,toKurus,stableStringify} from './core.js';
import {validHistoryDate} from './history-core.js';
export const isLedgerCostKind=k=>['customer_collection','company_work_expense'].includes(k);
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const text=(s,n=200)=>typeof s==='string'&&s===s.trim()&&s.length>0&&s.length<=n;
const money=n=>typeof n==='number'&&Number.isFinite(n)&&n>0&&n<=1e9&&Math.abs(n*100-Math.round(n*100))<1e-6;
const single=(d,s,n)=>{const rows=(d[s]||[]).filter(x=>isActive(x)&&x.active!==false&&normKey(x.name)===normKey(n));if(rows.length!==1)throw Error('Tek ve etkin kart bulunmalı: '+n);return rows[0];};
export function readLedgerCostRow(r,now=Date.now()){
 const collection=r?.kind==='customer_collection';
 const keys=['source_key','kind','date','vehicle','personnel','customer','work_source_key','amount','description','raw_message',...(collection?['cash_status']:['quarry','category','vat_status'])];
 if(!exact(r,keys)||!isLedgerCostKind(r.kind)||!text(r.source_key,120)||!validHistoryDate(r.date,new Date(now).toISOString().slice(0,10))||!['vehicle','personnel','customer'].every(k=>text(r[k]))||!text(r.work_source_key,120)||r.source_key===r.work_source_key||!money(r.amount)||!text(r.description,2000)||!text(r.raw_message,20000))throw Error('Kayıtlı işe bağlı kasa kaynağı eksik/geçersiz');
 if(collection?r.cash_status!=='KASAYA_TESLIM_EDILDI':!text(r.quarry)||r.category!=='Malzeme'||r.vat_status!=='unknown')throw Error('Kasaya teslim veya şirket malzeme ödemesi açıkça belirtilmeli');
 return structuredClone(r);
}
export function ledgerCostBindings(p,d){
 const r=p.row,rows={vehicles:single(d,'vehicles',r.vehicle),personnel:single(d,'personnel',r.personnel),customers:single(d,'customers',r.customer)};
 if(r.kind==='company_work_expense')rows.quarries=single(d,'quarries',r.quarry);
 const matches=(d.work_records||[]).filter(w=>isActive(w)&&w.history_source?.row_id===r.work_source_key);
 if(matches.length!==1)throw Error('Mali kaydın bağlı olduğu iş tek olarak kayıtlı olmalı');
 const w=matches[0];
 if(w.date!==r.date||w.customer_id!==rows.customers.id||w.personnel_id!==rows.personnel.id||w.vehicle_id!==rows.vehicles.id||(rows.quarries&&w.quarry_id!==rows.quarries.id))throw Error('İşin tarih, müşteri, personel, araç veya ocak eşleşmesi farklı');
 const bindings=Object.fromEntries(Object.entries(rows).map(([s,x])=>[s,{id:x.id,revision:x.updated_at||null}]));
 // Partial receipts do not depend on a later price edit; freeze their actual work context.
 bindings.work_records={id:w.id,revision:stableStringify({date:w.date,customer_id:w.customer_id,personnel_id:w.personnel_id,vehicle_id:w.vehicle_id,quarry_id:w.quarry_id||null,source:w.history_source.row_id})};
 return bindings;
}
export function ledgerCostPlan(p,d,choice,digest,bindings,sourcePrefix){
 const r=p.row;
 if(!exact(choice,['confirmed','amount'])||choice.confirmed!==true||!money(choice.amount)||toKurus(choice.amount)!==toKurus(r.amount))throw Error('Telefonda gerçek tutarı kontrol edip kartı işaretleyin');
 if(stableStringify(ledgerCostBindings(p,d))!==stableStringify(bindings))throw Error('İş veya kart bağlamı değişmiş; güncel kaydı kontrol edin');
 const old=d.meta?.find(x=>x.key===sourcePrefix+r.source_key)?.value;
 if(old){if(old.digest!==digest)throw Object.assign(Error('OP_CONFLICT: aynı mali kaynak farklı içerik'),{code:'OP_CONFLICT'});assertLedgerCostSaved(p,d,old);return {existing:old,writes:{}};}
 const work=(d.work_records||[]).find(x=>x.id===bindings.work_records.id),collection=r.kind==='customer_collection',writes={meta:[]};
 const sameCash=(d.cash_records||[]).some(c=>isActive(c)&&c.date===r.date&&toKurus(c.amount)===toKurus(r.amount)&&(collection?c.cash_type==='Müşteriden Para Alındı'&&c.customer_id===work.customer_id:c.cash_type==='Şirket Gideri İçin Para Verildi'&&c.vehicle_id===work.vehicle_id));
 if(sameCash)throw Error('Aynı gün ve tutarda benzer kasa hareketi var; ikinci kayıt yazılmaz');
 const history_source={row_id:r.source_key,original_row:structuredClone(r),imported_at:new Date().toISOString()};
 const common={remote_cost_review_id:p.id,date:r.date,vehicle_id:work.vehicle_id,personnel_id:work.personnel_id,amount:r.amount,payment_method:'Nakit',description:r.description,history_source};
 let records;
 if(collection){
  const cash=newRecord({...common,customer_id:work.customer_id,site_id:work.site_id||null,work_record_id:work.id,cash_type:'Müşteriden Para Alındı',cash_status:'KASAYA_TESLIM_EDILDI',source_store:'work_records',source_id:work.id,request_id:r.source_key+':cash'});
  const cari=newRecord({remote_cost_review_id:p.id,date:r.date,customer_id:work.customer_id,type:'Tahsilat',amount:-r.amount,ref_id:cash.id,note:r.description,history_source});
  writes.cash_records=[cash];writes.cari_movements=[cari];records=[{store:'cash_records',id:cash.id},{store:'cari_movements',id:cari.id}];
 }else{
  if((d.expense_records||[]).some(e=>isActive(e)&&((e.source_store==='work_records'&&e.source_id===work.id)||e.history_source?.row_id===r.source_key||(e.date===r.date&&e.vehicle_id===work.vehicle_id&&toKurus(e.amount)===toKurus(r.amount)))))throw Error('Aynı işe bağlı veya benzer malzeme gideri var; mükerrer yazılmaz');
  const expense=newRecord({...common,customer_id:work.customer_id,site_id:work.site_id||null,quarry_id:bindings.quarries.id,company:r.quarry,category:'Malzeme',net_amount:null,kdv_amount:null,kdv_rate:null,receipt:'Hayır',source_store:'work_records',source_id:work.id,raw_message:r.raw_message});
  const cash=newRecord({...common,customer_id:null,work_record_id:work.id,cash_type:'Şirket Gideri İçin Para Verildi',cash_status:'KASADA',source_store:'expense_records',source_id:expense.id,request_id:r.source_key+':cash'});
  expense.cash_record_id=cash.id;writes.expense_records=[expense];writes.cash_records=[cash];records=[{store:'expense_records',id:expense.id},{store:'cash_records',id:cash.id}];
 }
 const link={digest,packet_id:p.id,kind:r.kind,amount:r.amount,work_id:work.id,records};writes.meta.push({key:sourcePrefix+r.source_key,value:link});return {writes,link};
}
export function assertLedgerCostSaved(p,d,link){
 const r=p.row,b=ledgerCostBindings(p,d),w=(d.work_records||[]).find(x=>x.id===link.work_id&&isActive(x));
 if(!w||w.id!==b.work_records.id||link.kind!==r.kind||toKurus(link.amount)!==toKurus(r.amount))throw Error('Önceki kasa kaydının iş bağlantısı değişmiş; ikinci kayıt yazılmaz');
 const get=s=>{const a=link.records.filter(x=>x.store===s);if(a.length!==1)throw Error('Önceki mali kayıt bağlantısı eksik');const x=(d[s]||[]).find(x=>x.id===a[0].id&&isActive(x));if(!x||x.date!==r.date||x.remote_cost_review_id!==p.id||stableStringify(x.history_source?.original_row)!==stableStringify(r))throw Error('Önceki mali kayıt eksik veya değişmiş');return x;};
 const cash=get('cash_records');
 if(cash.vehicle_id!==w.vehicle_id||cash.personnel_id!==w.personnel_id||cash.work_record_id!==w.id||cash.payment_method!=='Nakit'||toKurus(cash.amount)!==toKurus(r.amount))throw Error('Önceki kasa tutarı veya bağlamı değişmiş');
 if(r.kind==='customer_collection'){
  const cari=get('cari_movements');
  if(link.records.length!==2||cash.cash_type!=='Müşteriden Para Alındı'||cash.cash_status!=='KASAYA_TESLIM_EDILDI'||cash.customer_id!==w.customer_id||cash.source_store!=='work_records'||cash.source_id!==w.id||cari.type!=='Tahsilat'||cari.customer_id!==w.customer_id||cari.ref_id!==cash.id||toKurus(cari.amount)!==-toKurus(r.amount))throw Error('Tahsilat/kasa/cari bağlantısı değişmiş');
 }else{
  const expense=get('expense_records');
  if(link.records.length!==2||cash.cash_type!=='Şirket Gideri İçin Para Verildi'||cash.customer_id!==null||cash.source_store!=='expense_records'||cash.source_id!==expense.id||expense.source_store!=='work_records'||expense.source_id!==w.id||expense.customer_id!==w.customer_id||expense.vehicle_id!==w.vehicle_id||expense.personnel_id!==w.personnel_id||expense.quarry_id!==b.quarries.id||expense.cash_record_id!==cash.id||expense.payment_method!=='Nakit'||expense.reimbursement_status==='Bekliyor'||expense.kdv_rate!==null||expense.net_amount!==null||expense.kdv_amount!==null||toKurus(expense.amount)!==toKurus(r.amount))throw Error('Şirket gideri/kasa bağlantısı değişmiş');
 }
}
