import * as db from './db.js';
import {transaction} from './enterprise-db.js';
import {backupBeforeHistoryImport} from './backup.js';
import {HISTORY_STORES} from './history-core.js';
import {stableStringify} from './core.js';
import {BARTER_PREFIX,assertBarterLink} from './fuel-barter-core.js';
import {FUEL_DELIVERY_REVIEW,readFuelDeliveryPacket,fuelDeliveryPlan} from './fuel-delivery-core.js';
const digest=async p=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(stableStringify(p))))].map(x=>x.toString(16).padStart(2,'0')).join('');
const authority=(d,channel)=>{const a=d.meta.find(m=>m.key==='remote_approved_authority')?.value;if(!a?.enabled||a.channel!==channel)throw Error('Onaylı aktarım bağlantısı kapalı');};
const key=(channel,id)=>FUEL_DELIVERY_REVIEW+channel+':'+id;
export async function stageFuelDelivery(value,channel,{canWrite=()=>false}={}){
 const p=readFuelDeliveryPacket(value),hash=await digest(p);
 return transaction([...HISTORY_STORES,'meta'],(d,t)=>{
  if(!canWrite())throw Error('Oturum uygun değil');authority(d,channel);
  const old=d.meta.find(m=>m.key===key(channel,p.id))?.value;
  if(old){if(old.digest!==hash)throw Object.assign(Error('OP_CONFLICT: teslimat paketi değişmiş'),{code:'OP_CONFLICT'});if(old.result)assertBarterLink(d,d.meta.find(m=>m.key===BARTER_PREFIX+p.id)?.value);return old.result?{...old.result,replayed:true}:{status:'review',id:p.id,replayed:true};}
  t.add('meta',{key:key(channel,p.id),value:{packet:p,digest:hash,channel,reviewed:false}});return {status:'review',id:p.id};
 });
}
export async function pendingFuelDeliveries(){const a=await db.metaGet('remote_approved_authority');if(!a?.enabled)return [];return (await db.getAll('meta')).filter(m=>m.key.startsWith(FUEL_DELIVERY_REVIEW+a.channel+':')&&!m.value.reviewed).map(m=>m.value);}
export async function saveFuelDeliveryReview(id,{signature,selected=false,excessConfirmed=false}={}, {localApproval=false,canWrite=()=>false}={}){
 if(localApproval!==true||selected!==true||!canWrite())throw Error('Teslimat kartını ayrıca işaretleyip Kaydet seçin');
 const a=await db.metaGet('remote_approved_authority'),entry=a&&await db.metaGet(key(a.channel,id));if(!entry)throw Error('Teslimat kontrol kartı bulunamadı');
 const p=readFuelDeliveryPacket(entry.packet),hash=await digest(p);if(hash!==entry.digest)throw Error('Teslimat kaynağı değişmiş');
 // Validate before the safety backup, and revalidate atomically before any writes.
 const initial={...await db.dumpAll(),meta:await db.getAll('meta')};authority(initial,a.channel);if(entry.result){assertBarterLink(initial,initial.meta.find(m=>m.key===BARTER_PREFIX+p.id)?.value);return {...entry.result,replayed:true};}const preview=fuelDeliveryPlan(p,initial);if(preview.signature!==signature)throw Error('Litre hesabı değişmiş; önizlemeyi yenileyin');
 if(preview.balance_after_l<0&&excessConfirmed!==true)throw Error(preview.warnings.join(' '));
 await backupBeforeHistoryImport(db);
 return transaction([...HISTORY_STORES,'meta'],(d,t)=>{
  if(!canWrite())throw Error('Oturum kapandı');authority(d,a.channel);
  const current=d.meta.find(m=>m.key===key(a.channel,id))?.value;if(!current||current.digest!==hash)throw Error('Kontrol kaynağı değişmiş');
  if(current.result){assertBarterLink(d,d.meta.find(m=>m.key===BARTER_PREFIX+p.id)?.value);return {...current.result,replayed:true};}
  const plan=fuelDeliveryPlan(p,d);if(plan.signature!==signature)throw Error('Litre hesabı değişmiş; yeniden kontrol edin');if(plan.balance_after_l<0&&excessConfirmed!==true)throw Error('Fazla alınan mazot ayrıca onaylanmalı');
  for(const [store,rows]of Object.entries(plan.writes))for(const row of rows)t.add(store,row);
  t.add('meta',{key:BARTER_PREFIX+p.id,value:plan.link});
  const result={id:p.id,channel:a.channel,digest:hash,status:'saved',at:new Date().toISOString(),works:0,fuels:plan.writes.fuel_records.length,tanks:plan.writes.fuel_tank_movements.length,cards:0,received_liters:plan.received_l,closing_balance_l:plan.balance_after_l,excess_confirmed:plan.balance_after_l<0,record_ids:plan.link.records.map(r=>r.id)};
  t.put('meta',{key:key(a.channel,id),value:{...current,reviewed:true,result}});t.add('meta',{key:'remote-approved:'+a.channel+':'+p.id,value:result});return result;
 });
}
