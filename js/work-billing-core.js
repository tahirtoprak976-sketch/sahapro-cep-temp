// Explicit, additive customer charges. Never creates cash, fuel, dump costs or trips.
import {isActive,newRecord,stableStringify,calcHakedisLine,toKurus,fromKurus,TRUCK_TYPES} from './core.js';
import {isBillingOnly,isPhysicalWork,BILLING_LINK_FIELDS} from './work-role.js';
const fail = message => {throw Object.assign(Error(message),{code:'WORK_BILLING'});};
const physicalKeys=['id','date','customer_id','site_id','vehicle_id','personnel_id','work_type','material','quantity','unit','dump_site_id','dump_area','quarry_id','quarry','tonnage','tonnage_scope','dump_payer'];
const sourceFields=['date','vehicle_id','personnel_id','quantity','unit'];
export const billingScope = row => Object.fromEntries(physicalKeys.map(k=>[k,row[k]??null]));
export const billingStamp = row => stableStringify(row);
const active = (data,store) => (data[store]||[]).filter(isActive);
const single = (data,store,id) => {const r=active(data,store).find(x=>x.id===id&&x.active!==false);if(!r)fail('Etkin kayıt bulunamadı: '+store);return r;};
const number = v => {if(!['string','number'].includes(typeof v)||typeof v==='string'&&!v.trim())fail('Birim bedel ve KDV oranını açıkça girin.');const n=Number(v);if(!Number.isFinite(n))fail('Bedel ve KDV sonlu sayı olmalı.');return n;};
export function billingSource(data,id){
 const row=single(data,'work_records',id);
 if(!isPhysicalWork(row)||row.unit!=='Sefer'||!Number.isSafeInteger(row.quantity)||row.quantity<=0||![...TRUCK_TYPES,'Diğer'].includes(row.work_type))fail('Ek müşteri bedeli yalnız kayıtlı fiziksel seferden açılabilir.');
 if(row.vehicle_id)single(data,'vehicles',row.vehicle_id);
 single(data,'customers',row.customer_id);return row;
}
const assertCurrent = (row,stamp) => {if(!stamp||billingStamp(row)!==stamp)fail('Kaynak kayıt değişmiş; önizlemeyi yeniden açın.');};
function unlocked(data,row){
 if(row.price_snapshot?.locked||active(data,'hakedis').some(h=>h.status!=='İptal'&&(h.items||[]).some(i=>i.work_record_id===row.id)))fail('Hakedişe bağlı mevcut kayıt dönüştürülemez; mali kayıtlar korundu.');
 if(active(data,'slips').some(s=>(s.status!=='İptal'||s.signed_at)&&(s.work_record_id===row.id||(s.work_record_ids||[]).includes(row.id)))||row.slip_id||row.digital_slip_no||row.digital_slip_source_id||row.driver_entry_id)fail('Fiş veya şoför kaydına bağlı mevcut iş dönüştürülemez.');
 if(['expense_records','maintenance_records','fuel_records'].some(s=>active(data,s).some(r=>r.work_record_id===row.id))||active(data,'cash_records').some(c=>c.work_record_id===row.id)||active(data,'dump_entries').some(e=>e.work_record_id===row.id)||active(data,'cost_allocations').some(a=>(a.targets||[]).some(t=>t.work_record_id===row.id))||active(data,'payables').some(b=>(b.items||[]).some(i=>i.work_record_id===row.id)))fail('Tahsilat, maliyet veya belge bağlantılı mevcut iş dönüştürülemez.');
 if(row.barter_group_id||row.included_loading||row.no_charge||row.yard_receipt||row.internal_work||row.job_included||row.contractor_id||row.dump_site_id||row.dump_cost||row.dump_estimate_snapshot||row.dump_tariff_snapshot||row.customer_fuel_allowance_l||row.fuel_rule_id)fail('Mali/operasyon bağlantılı kayıt otomatik dönüştürülmez.');
}
function customer(data,parent,id,siteId){
 const c=single(data,'customers',id);if(c.id===parent.customer_id||c.internal)fail('Farklı bir dış müşteri seçin.');
 if(c.fuel_only_pay||(Array.isArray(c.fuel_rules)?c.fuel_rules:[]).some(r=>r.only_pay))fail('Mazot karşılığı müşterinin ek bedeli ayrı incelenmeli.');
 if(siteId&&single(data,'sites',siteId).customer_id!==id)fail('Şantiye seçilen müşteriye ait değil.');return c;
}
export function billingPreview(data,fields){
 const parent=billingSource(data,fields.physical_work_id);assertCurrent(parent,fields.source_stamp);customer(data,parent,fields.customer_id,fields.site_id);
 const price=number(fields.unit_price),rate=number(fields.kdv_rate);if(price<0||rate<0||rate>100||typeof fields.kdv_included!=='boolean')fail('Bedel ve KDV dahil/hariç bilgisini doğrulayın.');
 if(!Number.isSafeInteger(Math.round(price*parent.quantity*100)))fail('Bedel güvenli sınırı aşıyor.');
 const line=calcHakedisLine({quantity:parent.quantity,unit_price:price,kdv_rate:rate,kdv_included:fields.kdv_included});
 return {parent,customer_id:fields.customer_id,site_id:fields.site_id||null,unit_price:price,kdv_rate:rate,kdv_included:fields.kdv_included,line};
}
export function createBillingPlan(data,fields){
 const p=billingPreview(data,fields);assertBillingState(data);const old=active(data,'work_records').find(r=>isBillingOnly(r)&&r.physical_work_id===p.parent.id&&r.customer_id===p.customer_id);
 if(old){if(old.site_id===p.site_id&&old.price_snapshot?.unit_price===p.unit_price&&old.price_snapshot?.kdv_rate===p.kdv_rate&&old.price_snapshot?.kdv_included===p.kdv_included)return {existing:old};fail('Bu taşıma ve müşteri için bedel zaten var; mevcut kaydı açın.');}
 const r=newRecord({date:p.parent.date,customer_id:p.customer_id,site_id:p.site_id,vehicle_id:p.parent.vehicle_id||null,personnel_id:p.parent.personnel_id||null,work_type:p.parent.work_type,material:p.parent.material||'',quantity:p.parent.quantity,unit:p.parent.unit,
  description:String(fields.description||'Ek müşteri bedeli').trim().slice(0,2000),billing_only:true,physical_work_id:p.parent.id,billing_source_snapshot:billingScope(p.parent),billing_linked_at:new Date().toISOString(),slip_status:'Fiziksel kayıtta',dump_site_id:null,quarry_id:null,dump_area:'',quarry:'',
  price_snapshot:{unit_price:p.unit_price,kdv_rate:p.kdv_rate,kdv_included:p.kdv_included,amount:fromKurus(toKurus(p.unit_price)*p.parent.quantity),kdv:p.line.kdv,total:p.line.total,price_source:'Manuel',price_scope:'Aynı taşımanın ek müşteri bedeli',snapshot_at:new Date().toISOString(),locked:false}});
 assertBillingState({...data,work_records:[...data.work_records,r]});return {record:r,parent:p.parent};
}
export function linkExistingBillingPlan(data,fields){
 const parent=billingSource(data,fields.physical_work_id);assertCurrent(parent,fields.source_stamp);
 const old=single(data,'work_records',fields.existing_work_id);assertCurrent(old,fields.existing_stamp);
 if(parent.id===old.id||isBillingOnly(old))fail('Farklı ve henüz bağlanmamış bir iş seçin.');
 customer(data,parent,old.customer_id,old.site_id);unlocked(data,old);
 if(sourceFields.some(k=>(parent[k]??null)!==(old[k]??null)))fail('Tarih, araç, personel, sefer miktarı ve birim aynı olmalı.');
 if(!old.price_snapshot||old.price_snapshot.unit_price==null||old.price_snapshot.unit_price===''||!Number.isFinite(Number(old.price_snapshot.unit_price)))fail('Mevcut bedeli önce tamamlayın; dönüşüm fiyat üretmez.');
 const next={...old,billing_only:true,physical_work_id:parent.id,billing_source_snapshot:billingScope(parent),billing_linked_at:new Date().toISOString(),updated_at:new Date().toISOString()};
 assertBillingState({...data,work_records:data.work_records.map(r=>r.id===old.id?next:r)});return {record:next,parent,before:old};
}
export function billingCandidates(data,sourceId){
 const p=billingSource(data,sourceId);
 return active(data,'work_records').filter(r=>r.id!==p.id&&isPhysicalWork(r)&&r.customer_id!==p.customer_id&&sourceFields.every(k=>(r[k]??null)===(p[k]??null))).map(r=>{let error='';try{unlocked(data,r);}catch(e){error=e.message;}return {record:r,blocked:error};});
}
export function assertBillingState(data){
 const all=data.work_records||[],seen=new Set();
 for(const r of all.filter(isActive)){
  if(!isBillingOnly(r)){if(r.physical_work_id||r.billing_source_snapshot)fail('Eksik ek müşteri bedeli işareti.');continue;}
  const parent=all.find(p=>p.id===r.physical_work_id&&isActive(p));
  if(!parent||!isPhysicalWork(parent)||r.customer_id===parent.customer_id||r.unit!=='Sefer'||!Number.isSafeInteger(r.quantity)||r.quantity<=0||sourceFields.some(k=>(r[k]??null)!==(parent[k]??null))||stableStringify(r.billing_source_snapshot)!==stableStringify(billingScope(parent)))fail('Ek müşteri bedelinin fiziksel kaynağı değişmiş veya silinmiş; bağlı kayıtları inceleyin.');
  const ps=r.price_snapshot;if(!ps||['unit_price','kdv_rate','amount',...['kdv','total'].filter(k=>Object.hasOwn(ps||{},k))].some(k=>!['number','string'].includes(typeof ps[k])||typeof ps[k]==='string'&&!ps[k].trim()||!Number.isFinite(Number(ps[k]))||!Number.isSafeInteger(Math.round(Number(ps[k])*100))||Number(ps[k])<0)||Number(ps.kdv_rate)>100||typeof ps.kdv_included!=='boolean')fail('Ek müşteri bedelinin fiyat veya KDV kaynağı eksik/geçersiz.');
  const pair=parent.id+'|'+r.customer_id;if(seen.has(pair))fail('Aynı taşıma/müşteri için ikinci bedel olamaz.');seen.add(pair);
  if(r.dump_cost||r.dump_estimate_snapshot||r.dump_tariff_snapshot||r.dump_site_id||r.slip_id||r.digital_slip_no||r.driver_entry_id||r.barter_group_id||r.included_loading||r.yard_receipt||r.customer_fuel_allowance_l||r.fuel_rule_id)fail('Ek müşteri bedeli ikinci fiş, yakıt veya döküm maliyeti taşıyamaz.');
 }
}
export function assertBillingChanges(data,writes,{allowLink=false}={}){
 const changed=writes.filter(w=>w.store==='work_records');if(!changed.length)return;
 for(const {row} of changed){const old=(data.work_records||[]).find(r=>r.id===row.id);
  if(isBillingOnly(old)&&['customer_id','site_id','date','vehicle_id','personnel_id','work_type','material','quantity','unit'].some(k=>stableStringify(old[k]??null)!==stableStringify(row[k]??null)))fail('Ek bedelin müşterisi ve fiziksel kapsamı değiştirilemez; bedeli ayrı inceleyin.');
  if(BILLING_LINK_FIELDS.some(k=>stableStringify(old?.[k]??null)!==stableStringify(row[k]??null))&&!allowLink)fail('Fiziksel bağlantı yalnız ek müşteri bedeli ekranında değiştirilebilir.');
 }
 const all=new Map((data.work_records||[]).map(r=>[r.id,r]));for(const {row}of changed)all.set(row.id,row);assertBillingState({...data,work_records:[...all.values()]});
}

export function assertBillingRestore(local,incoming){
 for(const old of (local.work_records||[]).filter(r=>isActive(r)&&isBillingOnly(r))){
  const next=(incoming.work_records||[]).find(r=>r.id===old.id);
  if(!next||!isActive(next)||BILLING_LINK_FIELDS.some(k=>stableStringify(old[k]??null)!==stableStringify(next[k]??null)))fail('Yedek mevcut ek müşteri bedeli bağlantısını değiştiremez; kayıtlar korundu.');
 }
 assertBillingState(incoming);
}
