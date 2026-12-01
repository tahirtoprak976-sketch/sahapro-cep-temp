// Explicitly selected unpriced work only. Pure preview; no money or scope inference.
import {isActive,WORK_TYPES,WORK_UNITS,PRICE_VEHICLE_GROUPS,priceVehicleContext,rankPrices,stableStringify,toKurus,fromKurus} from './core.js';
import {hasWorkPrice} from './collect-core.js';
import {validDate} from './driver-delivery.js';
import {hakedisNumber} from './hakedis-validation.js';
import {priceSnapshotFor} from './price-rule-core.js';
import {jobFor} from './job-core.js';
import {fuelRulesOf} from './assistant-rules.js';
import {pendingPrincipal} from './hakedis-vat.js';
const live=(d,s)=>(d[s]||[]).filter(isActive);
const fail=m=>{throw Object.assign(Error(m),{code:'BULK_PRICE_INVALID'});};
// Units come from the selected vehicle's stored work; no name/type inference.
export function bulkVehicleUnits(d,vehicleId){
 if(!live(d,'vehicles').some(v=>v.id===vehicleId&&v.active!==false))return [];
 const used=live(d,'work_records').filter(w=>w.vehicle_id===vehicleId&&WORK_UNITS.includes(w.unit)).map(w=>w.unit);
 const source=used.length?used:live(d,'price_book').filter(p=>p.vehicle_id===vehicleId&&p.active!==false).map(p=>p.unit);
 return WORK_UNITS.filter(unit=>source.includes(unit));
}
export function bulkPricePreview(d,input){
 const vehicleMode=Object.hasOwn(input,'vehicle_id');
 const s={customer_id:input.customer_id||'',site_id:input.site_id||'',...(vehicleMode?{vehicle_id:input.vehicle_id}:{}),vehicle_group:vehicleMode?'':input.vehicle_group||'',work_type:vehicleMode?null:input.work_type,unit:input.unit,from:input.from,to:input.to,price:hakedisNumber(input.price),kdv_rate:hakedisNumber(input.kdv_rate),kdv_included:input.kdv_included};
 if(!validDate(s.from)||!validDate(s.to)||s.from>s.to)fail('Geçerli başlangıç ve bitiş tarihi seçin.');
 if((!vehicleMode&&!WORK_TYPES.includes(s.work_type))||!WORK_UNITS.includes(s.unit))fail('Araç için geçerli birim seçin.');
 if(s.price==null||s.price<0||!Number.isSafeInteger(Math.round(s.price*100)))fail('Birim fiyatı yazın; bedelsiz iş için açıkça 0 girin.');
 if(s.kdv_rate==null||s.kdv_rate<0||s.kdv_rate>100||typeof s.kdv_included!=='boolean')fail('KDV oranını ve dahil / hariç temelini açıkça seçin.');
 if(s.vehicle_group&&!PRICE_VEHICLE_GROUPS[s.vehicle_group])fail('Araç grubu geçersiz.');
 const customers=live(d,'customers').filter(c=>!c.internal),sites=live(d,'sites'),vehicles=live(d,'vehicles');
 if(vehicleMode&&(typeof s.vehicle_id!=='string'||!s.vehicle_id||!vehicles.some(v=>v.id===s.vehicle_id&&v.active!==false)))fail('Kayıtlı aktif araç / makine seçin.');
 if(s.customer_id&&!customers.some(c=>c.id===s.customer_id))fail('Müşteri bulunamadı.');
 if(s.site_id&&!sites.some(x=>x.id===s.site_id&&x.customer_id===s.customer_id))fail('Şantiye seçilen müşteriye ait olmalı.');
 const locked=new Set(live(d,'hakedis').filter(h=>h.status!=='İptal').flatMap(h=>(h.items||[]).map(i=>i.work_record_id)));
 const rule={...s};delete rule.from;delete rule.to;
 const rows=[];
 for(const w of live(d,'work_records')){
  if((s.customer_id&&w.customer_id!==s.customer_id)||(s.site_id&&w.site_id!==s.site_id)||(s.vehicle_id&&w.vehicle_id!==s.vehicle_id)||(!vehicleMode&&w.work_type!==s.work_type)||w.unit!==s.unit||!validDate(w.date)||w.date<s.from||w.date>s.to)continue;
  const customer=customers.find(c=>c.id===w.customer_id),vehicle=vehicles.find(v=>v.id===w.vehicle_id),ctx=priceVehicleContext(w,vehicle);
  if(s.vehicle_group&&!rankPrices([{...rule,price:1,customer_id:s.customer_id||null,site_id:s.site_id||null}],ctx).length)continue;
  const rates=rankPrices(d.price_book||[],ctx),job=jobFor(d,w),p=w.price_snapshot;
  let reason='';
  if(!customer)reason='Müşteri aktif değil veya iç iş';
  else if(!vehicle)reason='Araç kaydı doğrulanmalı';
  else if(w.site_id&&!sites.some(x=>x.id===w.site_id&&x.customer_id===w.customer_id))reason='Şantiye / müşteri bağlantısı doğrulanmalı';
  else if(locked.has(w.id)||p?.locked)reason='Hakedişe bağlı / kilitli';
  else if(w.barter_group_id||fuelRulesOf(customer).length||w.included_loading||w.fuel_rule_id||Number(w.customer_fuel_allowance_l)>0||['Mazot karşılığı','Sözleşmeye dahil','İç iş (kendi depo)'].includes(p?.price_source)||job)reason='Sözleşme / mazot / iç iş hesabı';
  else if(hasWorkPrice(w))reason='Mevcut fiyat korunuyor';
  else if(p&&(p.unit_price!=null&&p.unit_price!==''||p.amount!=null&&p.amount!==''))reason='Kayıtlı fiyat geçersiz; tekil inceleme gerekli';
  else if(p?.formula||rates.some(r=>r.e.formula))reason='Formüllü tarife ayrı incelenmeli';
  else if(!s.customer_id&&rates.some(r=>r.e.customer_id||r.e.site_id))reason='Özel müşteri / şantiye tarifesi korunuyor';
  else if(rates.some(r=>(r.e.customer_id||r.e.site_id)&&(Number(r.e.price)!==s.price||Number(r.e.kdv_rate)!==s.kdv_rate||typeof r.e.kdv_included!=='boolean'||r.e.kdv_included!==s.kdv_included)))reason='Özel tarife ile girilen fiyat çelişiyor';
  else if(!Number.isFinite(Number(w.quantity))||Number(w.quantity)<=0)reason='Miktar doğrulanmalı';
  const snapshot=reason?null:{...priceSnapshotFor(rule,w,null),price_source:'Manuel'};
  if(snapshot&&(!Number.isSafeInteger(Math.round(snapshot.amount*100))||!Number.isSafeInteger(Math.round(snapshot.amount*(1+s.kdv_rate/100)*100))))fail('Hesaplanan tutar geçersiz.');
  rows.push({work:w,customer:customer?.name||'Müşteri doğrulanmalı',vehicle:vehicle?.name||'Araç doğrulanmalı',reason,snapshot,principal:snapshot?pendingPrincipal({...w,price_snapshot:snapshot},snapshot.amount):null});
 }
 rows.sort((a,b)=>a.work.date.localeCompare(b.work.date)||a.work.id.localeCompare(b.work.id));
 const signature=stableStringify({scope:s,rows:rows.map(r=>({...r,snapshot:r.snapshot?Object.fromEntries(Object.entries(r.snapshot).filter(([k])=>k!=='snapshot_at')):null})),prices:live(d,'price_book'),customers,sites,vehicles,claims:live(d,'hakedis')});
 return {scope:s,rows,signature};
}
export function selectedBulkPrices(preview,ids){
 if(!Array.isArray(ids)||!ids.length||ids.length>500||new Set(ids).size!==ids.length)fail('1–500 uygun iş seçin.');
 const rows=ids.map(id=>preview.rows.find(r=>r.work.id===id&&!r.reason));
 if(rows.some(r=>!r))fail('Seçilen iş kapsam dışında veya korunuyor; önizlemeyi yenileyin.');
 const sum=key=>{const k=rows.reduce((n,r)=>n+toKurus(r[key]),0);if(!Number.isSafeInteger(k))fail('Toplam tutar geçersiz.');return fromKurus(k);};
 const entered=rows.reduce((n,r)=>n+toKurus(r.snapshot.amount),0);if(!Number.isSafeInteger(entered))fail('Toplam tutar geçersiz.');
 return {rows,count:rows.length,amount:sum('principal'),enteredAmount:fromKurus(entered)};
}
