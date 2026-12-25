// Araç katkısı: iş günündeki ana para ve defterde araca bağlanmış maliyet.
// Cari, tahsilat, stok alışı veya banka hareketinden ikinci tutar üretilmez.
import {isActive,todayStr,addDays,kdvRateOf,toKurus,fromKurus} from './core.js';
import {costLedger} from './enterprise-core.js';
import {applyAllocations,pricedBill} from './ledger-policy.js';
import {linkedDumpExpenseIds} from './dump-ledger-core.js';
import {pendingFuelSummary} from './historical-fuel.js';
import {maintenanceCategory,maintenanceSourceURL} from './maintenance-history-core.js';
import {PAID_FUEL_UNKNOWN} from './customer-paid-fuel.js';
import {claimWorkResolution} from './hakedis-finance.js';
import {pendingPrincipal} from './hakedis-vat.js';
import {hasWorkPrice,workAmount} from './collect-core.js';
import {isPhysicalWork} from './work-role.js';
import {isFreeWork} from './free-work-core.js';
import {validDate} from './driver-delivery.js';

export const costNames={fuel:'Yakıt',maintenance:'Bakım ve onarım',dump:'Döküm',other:'Gider ve alışlar'};
const kinds={fuel_records:'fuel',maintenance_records:'maintenance',work_records:'dump',dump_entries:'dump'};
const live=(d,s)=>(d[s]||[]).filter(r=>isActive(r)&&r.status!=='İptal');
const numeric=n=>['number','string'].includes(typeof n)&&String(n).trim()!==''&&Number.isFinite(+n)&&+n>=0&&Number.isSafeInteger(toKurus(n));
const positive=n=>numeric(n)&&+n>0;
const sum=(rows,key)=>fromKurus(rows.reduce((n,r)=>n+toKurus(r[key]),0));
const round=n=>Math.round(n*1000)/1000;

export function profitPeriod(period,today=todayStr()){
  const first=today.slice(0,8)+'01',last=addDays(first,-1);
  if(period==='last')return {from:last.slice(0,8)+'01',to:last};
  if(period==='year')return {from:today.slice(0,4)+'-01-01',to:today};
  return {from:period==='rolling'?addDays(today,-29):first,to:today};
}

export function workValue(d,w){
  const p=w.price_snapshot;
  if(isFreeWork(w))return {label:'Bedelsiz',amount:0};
  if(positive(w.customer_fuel_allowance_l)||w.fuel_rule_id||p?.price_source==='Mazot karşılığı')
    return {issue:'Mazot karşılığı iş · TL değeri yok'};
  if(w.included_loading||w.job_included||w.internal_work||['İç iş (kendi depo)','Sözleşmeye dahil'].includes(p?.price_source))
    return {issue:'İç iş veya sözleşme · araç payı ayrılmadı'};
  if(p?.kdv_included!=null&&typeof p.kdv_included!=='boolean')return {issue:'Fiyatın KDV temeli belirsiz'};
  const {claim,issue}=claimWorkResolution(d,w);
  if(issue)return {issue:'Hakediş bağlantısını kontrol edin'};
  if(claim)return {label:'Kesinleşen hakediş',amount:claim.net};
  if(!hasWorkPrice(w))return {issue:'İş fiyatı eksik',unpriced:true};
  if(p.kdv_included===true&&kdvRateOf(p.kdv_rate)==null)return {issue:'Dahil fiyatın KDV oranı eksik'};
  const amount=pendingPrincipal(w,workAmount(w));
  if(!numeric(amount))return {issue:'İş tutarını kontrol edin'};
  return {amount,label:w.billing_only?'Ek müşteri bedeli':'İş değeri',legacy:p.kdv_included==null};
}

function vehicleRow(d,v,scope,works,costs,links,dumpLinked){
  const id=v.id,match=r=>r.vehicle_id===id;
  const inPeriod=r=>validDate(r.date)&&r.date>=scope.from&&r.date<=scope.to;
  const history=works.filter(w=>match(w)&&isPhysicalWork(w)&&validDate(w.date)&&w.date<=scope.to);
  const physical=history.filter(inPeriod),last=history.map(w=>w.date).sort().at(-1)||null;
  const activity=works.filter(w=>match(w)&&inPeriod(w));
  const fuel=d.fuel_records.filter(r=>match(r)&&inPeriod(r));
  const pending=pendingFuelSummary(d,{...scope,vehicle_id:id});
  const issues=[],lines=[],units=new Map();
  const flag=(label,r,href)=>issues.push({label,date:r.date,href});
  let unpriced=0,earned=0,legacy=0,unknownDump=0;
  for(const w of activity){
    const href='#/isler/'+encodeURIComponent(w.id);
    if(!positive(w.quantity)||!w.unit){flag('Miktar veya birim eksik',w,href);continue;}
    if(isPhysicalWork(w)){
      if(w.contractor_id&&!costs.some(c=>c.vehicle_id===id&&c.work_record_id===w.id&&c.party_type==='contractor'&&c.party_id===w.contractor_id))
        flag('Taşeron maliyeti bu dönemde işe bağlı değil',w,href);
      units.set(w.unit,(units.get(w.unit)||0)+Number(w.quantity));
      if(positive(w.customer_fuel_allowance_l))earned+=Number(w.customer_fuel_allowance_l);
    }else if(!physical.some(p=>p.id===w.physical_work_id&&p.date===w.date)){
      flag('Ek bedelin asıl işini kontrol edin',w,href);continue;
    }
    const value=workValue(d,w);
    if(value.issue){flag(value.issue,w,href);if(value.unpriced)unpriced++;continue;}
    if(value.legacy)legacy++;
    lines.push({...value,date:w.date,href});
  }
  const costLink='#/maliyet?'+new URLSearchParams({...scope,vehicle_id:id});
  const parts=Object.fromEntries(Object.keys(costNames).map(k=>[k,0]));
  let estimated=0,gross=0,records=0;
  for(const r of costs.filter(match)){
    const value=r.known_tax?r.net:r.gross;
    if(r.unverified||r.remaining_estimated_amount===null){
      unknownDump++;
      flag('Döküm maliyeti doğrulanmadı',r,'#/isler/'+encodeURIComponent(r.work_record_id));
    }
    if(!numeric(value)||!numeric(r.gross)||(+value===0&&!r.unverified)){
      flag('Maliyet tutarını kontrol edin',r,costLink);continue;
    }
    const origin=r.source_store==='payables'?links.get(r.source_id)?.source_store:r.source_store;
    const kind=kinds[origin]||(r.party_type==='dump_site'?'dump':maintenanceCategory(r.category)?'maintenance':'other');
    parts[kind]+=toKurus(value);
    records++;
    if(r.estimated)estimated++;
    if(!r.known_tax)gross++;
  }
  for(const r of pending.rows)flag('Depo mutabakatı bekliyor',r,'#/depo');
  for(const b of d.payables.filter(pricedBill)){
    if(!b.source_id||!['maintenance_records','expense_records','fuel_records'].includes(b.source_store))continue;
    const source=d[b.source_store].find(x=>x.id===b.source_id);
    if(!source||(!match(source)&&!match(b))||(!inPeriod(b)&&!inPeriod(source)))continue;
    if(source.vehicle_id&&b.vehicle_id&&source.vehicle_id!==b.vehicle_id)
      flag('Alış ile kaynak araç farklı',b,'#/alislar/'+encodeURIComponent(b.id));
    else if(inPeriod(source)&&!inPeriod(b))flag('Bağlı alış başka dönemde',b,'#/alislar/'+encodeURIComponent(b.id));
  }
  let liters=0,received=0;
  for(const f of fuel){
    const href='#/yakit/'+encodeURIComponent(f.id);
    if(!positive(f.liters))flag('Yakıt litresi eksik',f,href);
    else {
      liters+=Number(f.liters);
      if(f.fuel_source==='Müşteri Verdi')received+=Number(f.liters);
    }
    if(f.cost_source===PAID_FUEL_UNKNOWN||
       (f.fuel_source!=='Müşteri Verdi'&&!positive(f.total??f.total_amount)&&!links.has('fuel_records:'+f.id)))
      flag('Yakıt maliyeti eksik',f,href);
  }
  for(const [store,key,label] of [['maintenance_records','cost','Bakım'],['expense_records','amount','Gider']]){
    for(const r of d[store]){
      if(!match(r)||!inPeriod(r)||r.dump_deposit||links.has(store+':'+r.id))continue;
      if(store==='expense_records'&&dumpLinked.has(r.id))continue;
      if(store==='maintenance_records'&&r.cost_mode==='tracking')continue;
      if(store==='maintenance_records'&&r.cost_mode==='existing'){
        if(!costs.some(c=>match(c)&&c.source_store===r.cost_source_store&&c.source_id===r.cost_source_id))
          flag('Bağlı bakım maliyetini kontrol edin',r,maintenanceSourceURL(store,r.id));
        continue;
      }
      if(!positive(r[key]??r.total_amount))flag(label+' tutarı eksik',r,maintenanceSourceURL(store,r.id));
    }
  }
  const active=!!(activity.length||records||fuel.length||issues.length);
  if(activity.length&&!records&&!issues.length)flag('Araca bağlı maliyet kaydı yok',{date:''},costLink);
  const income=sum(lines,'amount'),cost=fromKurus(Object.values(parts).reduce((a,b)=>a+b,0));
  const result=active&&!issues.length?fromKurus(toKurus(income)-toKurus(cost)):null;
  const days=new Set(physical.map(w=>w.date)).size;
  const unit=units.size===1?[...units.keys()][0]:null;
  const quantity=unit?units.get(unit):null;
  return {id,name:v.name,type:v.type,plate:v.plate,active,days,count:physical.length,last,
    units:Object.fromEntries([...units].map(([k,n])=>[k,round(n)])),unit,quantity,lines,issues,
    costLink,parts:Object.fromEntries(Object.entries(parts).map(([k,n])=>[k,fromKurus(n)])),
    unpriced,estimated,gross,legacy,records,unknownDump,income,cost,result,
    earned:round(earned),received:round(received),liters:round(liters),pending:pending.count,pendingLiters:pending.liters,
    perUnit:result!=null&&quantity?fromKurus(Math.round(toKurus(result)/quantity)):null,
    litersPerUnit:!pending.count&&quantity&&liters&&fuel.every(f=>positive(f.liters))?round(liters/quantity):null};
}

export function fleetTotals(rows){
  const active=rows.filter(r=>r.active),review=active.filter(r=>r.issues.length).length;
  return {active:active.length,review,income:sum(active,'income'),cost:sum(active,'cost'),
    result:active.length&&!review?sum(active,'result'):null};
}

export function fleetProfit(data,{from,to=todayStr()}={}){
  if(!validDate(from)||!validDate(to)||from>to)throw Error('Geçerli bir tarih aralığı seçin.');
  const d={...data};
  for(const s of ['work_records','maintenance_records','expense_records','fuel_records','payables'])d[s]=live(data,s);
  const vehicles=live(d,'vehicles'),ids=new Set(vehicles.map(v=>v.id));
  const links=new Map();
  for(const b of d.payables.filter(pricedBill)){
    links.set(b.id,b);
    if(b.source_store&&b.source_id)links.set(b.source_store+':'+b.source_id,b);
  }
  const scope={from,to},dumpLinked=linkedDumpExpenseIds(d);
  // Bazı eski alışlarda araç yalnız asıl fişte saklanmıştır.
  const ledger=costLedger(d,scope).map(c=>{
    const b=c.source_store==='payables'&&links.get(c.source_id);
    if(!b||c.vehicle_id||!['maintenance_records','expense_records','fuel_records'].includes(b.source_store))return c;
    const source=d[b.source_store].find(x=>x.id===b.source_id);
    return source?.vehicle_id?{...c,vehicle_id:source.vehicle_id}:c;
  });
  const costs=applyAllocations(d,ledger,scope);
  const rows=vehicles.map(v=>vehicleRow(d,v,scope,d.work_records,costs,links,dumpLinked));
  const outside=costs.filter(r=>!ids.has(r.vehicle_id));
  const orphanJobs=d.work_records.filter(w=>!ids.has(w.vehicle_id)&&w.date>=from&&w.date<=to).length;
  return {rows,orphanJobs,outside:outside.length,...fleetTotals(rows)};
}
