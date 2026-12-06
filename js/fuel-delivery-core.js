// Receipt-only packets are separate from non-empty freight packets.
import {isActive,normKey,newRecord,stableStringify} from './core.js';
import {validDate} from './driver-delivery.js';
import {customerFuelStatement} from './customer-fuel-statement.js';
import {assertNewFuelReceiptSources} from './fuel-receipt-source.js';
import {barterProjection} from './fuel-barter-core.js';
export const FUEL_DELIVERY_FORMAT='SAHAPRO_FUEL_DELIVERY_V1',FUEL_DELIVERY_REVIEW='fuel-delivery-review:';
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const text=s=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=200;
const fail=s=>{throw Error(s);};
const positive=n=>typeof n==='number'&&Number.isFinite(n)&&n>0&&n<=1e6&&Math.abs(n*1000-Math.round(n*1000))<1e-6;
export function readFuelDeliveryPacket(value,{now=Date.now()}={}){
 const p=typeof value==='string'?JSON.parse(value):value;
 if(!exact(p,['format','id','approved','customer','receipts'])||p.format!==FUEL_DELIVERY_FORMAT||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(p.id)||!text(p.customer))fail('Mazot teslimat paketi geçersiz');
 const a=p.approved;if(!exact(a,['confirmed','at','summary'])||a.confirmed!==true||typeof a.summary!=='string'||!a.summary.trim()||a.summary.length>2000||!Number.isFinite(Date.parse(a.at))||new Date(a.at).toISOString()!==a.at||now-Date.parse(a.at)>7*86400000||Date.parse(a.at)>now+300000)fail('Açık ve güncel teslimat onayı gerekli');
 if(!Array.isArray(p.receipts)||p.receipts.length<1||p.receipts.length>20)fail('En az bir gerçek teslimat gerekli');
 const keys=new Set(),today=new Date(now).toISOString().slice(0,10);
 for(const r of p.receipts){
  if(!exact(r,['source_key','date','liters','allocations','description'])||!text(r.source_key)||r.source_key.length>120||keys.has(r.source_key)||!validDate(r.date)||r.date>today||!positive(r.liters)||typeof r.description!=='string'||r.description.length>2000||!Array.isArray(r.allocations)||!r.allocations.length||r.allocations.length>20)fail('Teslimat kaynağı/tarihi/litresi geçersiz');keys.add(r.source_key);
  for(const t of r.allocations)if(!exact(t,['target','vehicle','personnel','liters'])||!['vehicle','tank'].includes(t.target)||!positive(t.liters)||!text(t.personnel)||(t.target==='vehicle'?!text(t.vehicle):t.vehicle!==null))fail('Araç veya depo teslimatı geçersiz');
  if(Math.round(r.allocations.reduce((n,t)=>n+t.liters,0)*1000)!==Math.round(r.liters*1000))fail('Dış teslimat ile dağılım toplamı uyuşmuyor');
 }
 return structuredClone(p);
}
export function fuelDeliveryPlan(value,data,{now=Date.now()}={}){
 const p=readFuelDeliveryPacket(value,{now}),one=(store,name)=>{const a=(data[store]||[]).filter(r=>isActive(r)&&r.active!==false&&normKey(r.name)===normKey(name));if(a.length!==1)fail('Kart tek eşleşmeli: '+name);return a[0];},customer=one('customers',p.customer);
 assertNewFuelReceiptSources(p.receipts,data,{customerId:customer.id});
 const before=customerFuelStatement(data,customer.id,{today:new Date(now).toISOString().slice(0,10)});
 if(before.quality_issues.length||before.current_balance_l===null)fail('Mevcut litre hesabı doğrulanamadı; kaynakları inceleyin');
 const received=p.receipts.reduce((n,r)=>n+Math.round(r.liters*1000),0)/1000,after=Math.round((before.current_balance_l-received)*1000)/1000;
 const signature=stableStringify({packet:p,rows:before.all_rows,balance:before.current_balance_l});
 const writes={work_records:[],fuel_records:[],fuel_tank_movements:[]},evidence={customer_id:customer.id,external_receipts:p.receipts,transfers:[],external_total_liters:received};
 for(const r of p.receipts)for(const t of r.allocations){
  const personnel=one('personnel',t.personnel),vehicle=t.target==='vehicle'?one('vehicles',t.vehicle):null;
  const common={date:r.date,customer_id:customer.id,personnel_id:personnel.id,vehicle_id:vehicle?.id||null,liters:t.liters,unit_price:null,total:null,barter_group_id:p.id,barter_evidence:evidence,history_source:{row_id:r.source_key,original_row:structuredClone(r),imported_at:new Date(now).toISOString()}};
  if(vehicle)writes.fuel_records.push(newRecord({...common,fuel_source:'Müşteri Verdi',cost_source:'Müşteriden sefer karşılığı; TL bedel belirtilmedi',receipt:'Müşteri',description:r.description}));
  else writes.fuel_tank_movements.push(newRecord({...common,move_type:'GİRİŞ',supplier_id:null}));
 }
 const link={packet_id:p.id,customer_id:customer.id,earned_liters:0,received_liters:received,period_difference_liters:-received,evidence,records:Object.entries(writes).flatMap(([store,rows])=>rows.map(r=>({store,id:r.id,fields:barterProjection(store,r)})))};
 return {packet:p,writes,link,signature,balance_before_l:before.current_balance_l,balance_after_l:after,received_l:received,warnings:after<0?[`Fazla alınan mazot: ${-after} L. Müşteri alacağı aşılacak; ayrıca onaylayın.`]:[]};
}
