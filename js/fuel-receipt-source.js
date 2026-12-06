import {stableStringify} from './core.js';
// An external delivery identity survives package UUIDs, allocation and tombstones.
export function assertNewFuelReceiptSources(receipts,data,{customerId}={}){
 const used=new Set();
 for(const store of ['fuel_records','fuel_tank_movements','pending_fuel_records'])for(const r of data[store]||[]){
  if(r.history_source?.row_id)used.add(r.history_source.row_id);
  for(const x of r.barter_evidence?.external_receipts||[])used.add(x.source_key);
 }
 for(const m of data.meta||[]){for(const x of m.value?.evidence?.external_receipts||[])used.add(x.source_key);if(m.key?.startsWith('remote-action-source:'))used.add(m.key.slice('remote-action-source:'.length));}
 const seen=new Set();for(const r of receipts){if(seen.has(r.source_key)||used.has(r.source_key))throw Object.assign(Error('Teslimat kaynağı zaten kullanılmış veya silinmiş. Otomatik birleştirilmez; insan incelemesi gerekli.'),{code:'FUEL_SOURCE_CONFLICT'});seen.add(r.source_key);}
 if(customerId)for(const receipt of receipts){
  const existing=[...(data.fuel_records||[]).filter(r=>r.fuel_source==='Müşteri Verdi'),...(data.fuel_tank_movements||[]).filter(r=>r.move_type==='GİRİŞ')].filter(r=>r.customer_id===customerId&&r.date===receipt.date);
  const candidates=[receipt.liters,...(receipt.allocations||[]).map(a=>a.liters)];
  if(existing.some(r=>candidates.some(n=>Math.abs(Number(r.liters)-n)<1e-6))||existing.length&&Math.abs(existing.reduce((n,r)=>n+Number(r.liters),0)-receipt.liters)<1e-6)throw Object.assign(Error('Aynı gün benzer müşteri teslimatı var; kaynak eşliği kesin değil. Otomatik birleştirilmez; insan incelemesi gerekli.'),{code:'FUEL_RECEIPT_REVIEW'});
 }
}
export function fuelReceiptQuality(data,ids){
 const groups=new Map(),issues=[],owners=new Map();
 for(const store of ['fuel_records','fuel_tank_movements'])for(const r of data[store]||[]){if(!ids.has(r.customer_id)||!r.barter_group_id)continue;if(r.deleted_at){issues.push({code:'FUEL_SOURCE_INACTIVE',id:r.id,date:r.date});continue;}const g=groups.get(r.barter_group_id)||[];g.push({...r,store});groups.set(r.barter_group_id,g);}
 for(const [group,rows]of groups){
  const evidence=rows[0].barter_evidence,source=evidence?.external_receipts||[],date=rows[0].date;
  if(!evidence||!Number.isFinite(evidence.external_total_liters)||source.some(r=>!Number.isFinite(r.liters)||r.liters<=0)||rows.some(r=>stableStringify(r.barter_evidence)!==stableStringify(evidence))||Math.abs(rows.reduce((n,r)=>n+Number(r.liters),0)-Number(evidence.external_total_liters))>0.000001||Math.abs(source.reduce((n,r)=>n+Number(r.liters),0)-Number(evidence.external_total_liters))>0.000001)issues.push({code:'FUEL_SOURCE_INCONSISTENT',id:group,date});
  const local=new Set();for(const r of source){if(!r.source_key||local.has(r.source_key)||owners.has(r.source_key)&&owners.get(r.source_key)!==group)issues.push({code:'FUEL_SOURCE_REUSED',id:group,date});local.add(r.source_key);owners.set(r.source_key,group);}
 }
 return issues;
}
