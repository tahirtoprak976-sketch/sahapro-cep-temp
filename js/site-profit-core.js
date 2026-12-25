// Salt okunur. Her satır bir kez (borçlu müşteri, şantiye) çiftine yazılır.
// Tutarlar son sunuma kadar kuruştur. Bir ödeme asla ikinci gelir/gider olmaz.
import {isActive, toKurus, fromKurus, todayStr, kdvRateOf} from './core.js';
import {validDate} from './driver-delivery.js';
import {workValue} from './fleet-profit-core.js';
import {costLedger,siteChargeRows} from './enterprise-core.js';
import {applyAllocations,pricedBill} from './ledger-policy.js';
import {linkedDumpExpenseIds} from './dump-ledger-core.js';
import {maintenanceCategory} from './maintenance-history-core.js';
import {splitAmount} from './solo-core.js';
import {dailyCost} from './job-cost.js';
import {DEAL_SEFER,isIncluded} from './job-core.js';
import {isPhysicalWork} from './work-role.js';
import {pendingFuelSummary} from './historical-fuel.js';
import {PAID_FUEL_UNKNOWN} from './customer-paid-fuel.js';
import {collectionAgenda} from './collection-agenda.js';

export const buckets={fuel:'Yakıt',dump:'Döküm',labor:'Personel',rental:'Taşeron',maintenance:'Bakım',other:'Diğer'};
const valid=n=>['number','string'].includes(typeof n)&&String(n).trim()!==''&&Number(n)>=0&&Number.isSafeInteger(toKurus(n));
const positive=n=>valid(n)&&toKurus(n)>0;
const live=(d,key)=>(d[key]||[]).filter(r=>isActive(r)&&r.status!=='İptal');
const index=rows=>new Map(rows.map(r=>[r.id,r]));
const enc=encodeURIComponent;
const total=rows=>rows.reduce((n,r)=>n+r.cents,0);
function by(rows,key){
  const m=new Map();
  for(const r of rows){
    const k=key(r);
    if(!m.has(k))m.set(k,[]);
    m.get(k).push(r);
  }
  return m;
}
function costKind(r,store){
  if(['work_records','dump_entries'].includes(store)||r.party_type==='dump_site'||r.category==='Döküm')return 'dump';
  if(r.party_type==='contractor')return 'rental';
  if(store==='fuel_records'||r.category==='Yakıt')return 'fuel';
  if(store==='payroll_entries'||r.category==='Personel')return 'labor';
  if(store==='maintenance_records'||maintenanceCategory(r.category))return 'maintenance';
  return 'other';
}
function summarize(groups,margin){
  const jobs=groups.flatMap(g=>g.jobs),sales=groups.flatMap(g=>g.sales),costs=groups.flatMap(g=>g.costs);
  const flags=groups.flatMap(g=>g.flags);
  const income=total(sales),actual=total(costs.filter(x=>!x.estimate)),estimated=total(costs)-actual;
  const cost=actual+estimated;
  if(![income,actual,estimated,cost].every(Number.isSafeInteger))throw Error('Tutarlar hesap sınırını aşıyor. Dönemi daraltın.');
  const result=!groups.length||flags.length?null:income-cost;
  const rate=result!=null&&income>0?100*result/income:null;
  const state=!groups.length?'idle':result==null?'review':result<0?'loss':rate==null||rate<margin?'low':'good';
  const units=new Map();
  for(const w of jobs)if(w.unit&&positive(w.quantity))units.set(w.unit,(units.get(w.unit)||0)+Number(w.quantity));
  // Birim önerisi yalnız karşılaştırılabilir tek tarife için. Eski fiyatı değiştirmez.
  let price=null;
  if(result!=null&&groups.length===1&&cost>0&&income>0&&jobs.length&&sales.length===jobs.length&&
      sales.every(x=>x.standard)&&units.size===1&&new Set(jobs.map(w=>JSON.stringify([w.work_type,w.vehicle_id,w.material]))).size===1){
    const [[unit,quantity]]=units;
    const target=Math.ceil(cost*100/((100-margin)*quantity));
    if(Number.isSafeInteger(target))price={unit,current:fromKurus(Math.round(income/quantity)),target:fromKurus(target)};
  }
  return {income:fromKurus(income),actual:fromKurus(actual),estimated:fromKurus(estimated),cost:fromKurus(cost),
    result:result==null?null:fromKurus(result),rate,state,price,units:[...units],count:jobs.length,flags,costs,sales};
}

export function siteProfit(data,{from,to,today=todayStr(),margin=25,notes={}}={}){
  if(!validDate(today)||!validDate(from)||!validDate(to)||from>to||to>today)throw Error('Başlangıç ve bitişi kontrol edin. Gelecek günler alınmaz.');
  if(!Number.isInteger(margin)||margin<0||margin>99)throw Error('Hedef oran 0 ile 99 arasında tam sayı olmalı.');
  const d={...data},scope={from,to};
  for(const s of ['work_records','fuel_records','expense_records','maintenance_records','payables','cari_movements','payroll_entries','hakedis'])d[s]=live(data,s);
  const period=r=>validDate(r.date)&&r.date>=from&&r.date<=to;
  const customers=index(live(d,'customers')),sites=index(live(d,'sites')),works=index(d.work_records);
  const people=index(live(d,'personnel')),groups=new Map(),excluded={jobs:0,costs:0,dates:0};
  const flag=(g,text,href='')=>{
    if(g&&!g.flags.some(x=>x.text===text&&x.href===href))g.flags.push({text,href});
  };
  function group(cid,sid){
    const site=sites.get(sid);
    // Şantiye sahibi ile borçlu ayrıdır. İşteki muhatap her zaman korunur.
    const id=cid||site?.customer_id,c=customers.get(id);
    if(!c||c.internal)return null;
    const key=JSON.stringify([id,sid||null]);
    if(!groups.has(key))groups.set(key,{key,cid:id,sid:sid||null,customer:c.name,
      site:site?.name||(sid?'Şantiye bulunamadı':'Şantiye belirtilmedi'),jobs:[],costs:[],sales:[],flags:[]});
    const g=groups.get(key);
    if(sid&&(!site||site.customer_id!==id))flag(g,'Şantiye sahibi ve borçlu eşleşmesini inceleyin','#/musteriler/'+enc(id));
    return g;
  }
  const workGroup=w=>w?.customer_id?group(w.customer_id,w.site_id):null;
  const charges=siteChargeRows(d,scope).filter(period);
  for(const r of charges){
    const g=group(r.customer_id,r.site_id);
    if(!g)continue;
    const href='#/is-sozlesmesi/'+enc(r.site_id);
    if(!positive(r.net)||!positive(r.gross)||!valid(r.tax)||toKurus(r.net)+toKurus(r.tax)!==toKurus(r.gross)||
       charges.filter(x=>x.site_id===r.site_id).length!==1){
      flag(g,'Sözleşme tutarını inceleyin',href);continue;
    }
    g.sales.push({contract:true,cents:toKurus(r.net),label:r.kind==='goturu'?'Götürü':'Metraj',date:r.date,href});
  }
  const activity=d.work_records.filter(period),physical=activity.filter(isPhysicalWork);
  for(const w of activity){
    const g=workGroup(w),href='#/isler/'+enc(w.id);
    if(!g){excluded.jobs++;continue;}
    if(isPhysicalWork(w))g.jobs.push(w);
    else{
      const parent=works.get(w.physical_work_id);
      if(!parent||!isPhysicalWork(parent)||parent.date!==w.date||parent.vehicle_id!==w.vehicle_id||
         parent.unit!==w.unit||Number(parent.quantity)!==Number(w.quantity)){
        flag(g,'Ek bedelin asıl işini inceleyin',href);continue;
      }
    }
    if(!positive(w.quantity)||!w.unit){flag(g,'Miktar veya birim eksik',href);continue;}
    if(isIncluded(w)||w.included_loading||w.job_included){
      const covered=g.sales.some(x=>x.contract);
      const parent=works.get(w.included_in_work_id);
      if(!covered&&!(parent&&period(parent)&&parent.site_id===w.site_id&&parent.customer_id===w.customer_id&&!isIncluded(parent))&&
        !activity.some(x=>x.site_id===w.site_id&&x.customer_id===w.customer_id&&x.price_snapshot?.price_source===DEAL_SEFER))
        flag(g,'Dahil işin dönem bedelini kontrol edin',w.site_id?'#/is-sozlesmesi/'+enc(w.site_id):href);
      continue;
    }
    if(w.price_snapshot?.kdv_included===true&&kdvRateOf(w.price_snapshot.kdv_rate)==null){
      flag(g,'KDV dahil işin oranı eksik',href);continue;
    }
    const value=workValue(d,w);
    if(value.issue){flag(g,value.issue,href);continue;}
    g.sales.push({cents:toKurus(value.amount),label:value.label,date:w.date,href,
      standard:isPhysicalWork(w)&&!w.no_charge&&!value.legacy&&value.amount>0});
  }

  const bills=index(d.payables.filter(pricedBill));
  const linked=new Set([...bills.values()].map(b=>b.source_store+':'+b.source_id));
  const origins=new Map();
  for(const store of ['expense_records','maintenance_records','fuel_records'])
    for(const r of d[store])origins.set(store+':'+r.id,r);
  const vehicleJobs=by(physical,w=>w.vehicle_id);
  const pending=new Set(pendingFuelSummary(d,scope).rows.map(r=>r.vehicle_id));
  const pool=new Map(),assigned=new Set(),laborGroups=new Set();
  const affected=(id,text,href)=>{
    if(id)for(const w of vehicleJobs.get(id)||[])flag(workGroup(w),text,href);
  };
  const ledger=applyAllocations(d,costLedger(d,scope),scope);
  for(const r of ledger){
    if(!period(r)){excluded.dates++;continue;}
    const b=r.source_store==='payables'&&bills.get(r.source_id);
    const original=b&&origins.get(b.source_store+':'+b.source_id);
    const job=works.get(r.work_record_id||original?.work_record_id);
    const vid=r.vehicle_id||original?.vehicle_id||job?.vehicle_id;
    const sid=r.allocation_id?r.site_id:job?.site_id||r.site_id||original?.site_id;
    const cid=r.allocation_id?null:job?.customer_id||r.customer_id||original?.customer_id;
    const g=group(cid,sid),kind=costKind(r,b?.source_store||r.source_store);
    const href=b?'#/alislar/'+enc(b.id):r.work_record_id?'#/isler/'+enc(r.work_record_id):
      '#/maliyet?'+new URLSearchParams({...scope,...(sid?{site_id:sid}:{}),...(vid?{vehicle_id:vid}:{})});
    if(r.known_tax&&(!valid(r.tax)||toKurus(r.net)+toKurus(r.tax)!==toKurus(r.gross)||
       (r.kdv_rate!=null&&kdvRateOf(r.kdv_rate)==null))){
      if(g)flag(g,'Maliyetin KDV ayrımını kontrol edin',href);else affected(vid,'Maliyetin KDV ayrımını kontrol edin',href);
      continue;
    }
    const value=r.known_tax?r.net:r.gross;
    if(!valid(value)||!valid(r.gross)||r.unverified||r.remaining_estimated_amount===null||!positive(value)){
      const reason=kind==='dump'?'Döküm maliyeti doğrulanmadı':'Maliyet tutarı eksik';
      if(g)flag(g,reason,href);else affected(vid,reason,href);
      if(!valid(value)||!positive(value))continue;
    }
    const line={kind,cents:toKurus(value),gross:!r.known_tax,estimate:!!r.estimated,date:r.date,href,vehicle:vid,
      job:r.work_record_id,party:r.party_id};
    if(!g){
      if(kind==='fuel'&&vid&&!sid&&!cid&&!r.allocation_id&&vehicleJobs.has(vid))
        pool.set(vid,(pool.get(vid)||0)+line.cents);
      else excluded.costs++;
      continue;
    }
    if(!r.allocation_id&&original&&((original.site_id&&original.site_id!==sid)||(original.customer_id&&original.customer_id!==cid))){
      flag(g,'Alışın kaynak bağlantısı farklı',href);flag(group(original.customer_id,original.site_id),'Alışın kaynak bağlantısı farklı',href);continue;
    }
    if(kind==='dump'&&r.estimated&&positive(r.confirmed_amount)&&toKurus(r.confirmed_amount)<=line.cents){
      const confirmed=toKurus(r.confirmed_amount);
      g.costs.push({...line,estimate:false,cents:confirmed});
      line.cents-=confirmed;
    }
    if(line.cents)g.costs.push(line);
    if(kind==='fuel'&&vid)assigned.add(vid);
    if(kind==='labor')laborGroups.add(g.key);
  }
  // Bağlı belge farklı dönemdeyse asıl masraf ikinci kez eklenmez.
  for(const b of bills.values()){
    const source=origins.get(b.source_store+':'+b.source_id);
    if(source&&period(source)&&!period(b)){
      const href='#/alislar/'+enc(b.id),g=group(source.customer_id,source.site_id);
      if(g)flag(g,'Bağlı alış başka dönemde',href);
      else affected(source.vehicle_id,'Bağlı alış başka dönemde',href);
    }
  }
  const deposits=linkedDumpExpenseIds(d);
  for(const [key,r] of origins){
    if(!validDate(r.date)){excluded.dates++;continue;}
    if(!period(r)||r.dump_deposit||linked.has(key))continue;
    const store=key.split(':')[0],fuel=store==='fuel_records';
    if(store==='expense_records'&&deposits.has(r.id))continue;
    if(store==='maintenance_records'&&['tracking','existing'].includes(r.cost_mode))continue;
    if(fuel&&r.fuel_source==='Müşteri Verdi')continue;
    if(positive((fuel?r.total:store==='expense_records'?r.amount:r.cost)??r.total_amount)&&r.cost_source!==PAID_FUEL_UNKNOWN)continue;
    const g=group(r.customer_id,r.site_id),text=fuel?'Yakıt tutarı eksik':'Masraf tutarı eksik';
    const href='#/'+(fuel?'yakit':store==='expense_records'?'gider':'bakim')+'/'+enc(r.id);
    if(g)flag(g,text,href);else affected(r.vehicle_id,text,href);
  }
  // Tahmin yalnız aynı aracın tek birimle çalıştığı dönemlerde. Kayıtlı
  // şantiye paylarını yeniden dağıtma. İç işler de paydada kalır.
  for(const [vid,ws] of vehicleJobs){
    const href=vid?'#/filo-kar?vehicle_id='+enc(vid):'#/isler';
    if(pending.has(vid))affected(vid,'Depo mutabakatı bekliyor',href);
    if(!pool.has(vid))continue;
    if(assigned.has(vid)||new Set(ws.map(w=>w.unit)).size!==1||ws.some(w=>!positive(w.quantity)||!w.unit||w.contractor_id)){
      affected(vid,'Yakıtın işlere dağılımını doğrulayın',href);excluded.costs++;continue;
    }
    const shares=splitAmount(fromKurus(pool.get(vid)),ws.map(w=>Number(w.quantity)));
    ws.forEach((w,i)=>{
      const g=workGroup(w);
      if(g)g.costs.push({kind:'fuel',estimate:true,cents:toKurus(shares[i]),vehicle:vid,href});
      else excluded.costs++;
    });
  }
  const days=by(physical.filter(w=>w.personnel_id&&!w.contractor_id),w=>JSON.stringify([w.personnel_id,w.date]));
  for(const ws of days.values()){
    const daily=dailyCost(people.get(ws[0].personnel_id));
    const partial=ws.some(w=>laborGroups.has(workGroup(w)?.key));
    const shares=!partial&&positive(daily?.tl)?splitAmount(daily.tl,ws.map(()=>1)):null;
    ws.forEach((w,i)=>{
      const g=workGroup(w);
      if(!g||laborGroups.has(g.key))return;
      if(!shares)flag(g,partial?'Personel payı kısmen dağıtılmış':'İşçilik maliyeti eksik','#/personel');
      else g.costs.push({kind:'labor',estimate:true,cents:toKurus(shares[i]),date:w.date,href:'#/isler/'+enc(w.id)});
    });
  }
  for(const g of groups.values()){
    for(const w of g.jobs){
      const href='#/isler/'+enc(w.id);
      if(w.contractor_id){
        if(!g.costs.some(x=>x.kind==='rental'&&x.job===w.id&&x.party===w.contractor_id))
          flag(g,'İşe bağlı taşeron maliyeti eksik',href);
        continue;
      }
      if(!w.personnel_id&&!laborGroups.has(g.key))flag(g,'Personel payı belirlenemedi',href);
      if(!g.costs.some(x=>x.kind==='fuel'&&(!x.vehicle||x.vehicle===w.vehicle_id)))flag(g,'Yakıt payı eksik',href);
    }
    if(!g.sales.length&&!g.flags.length)flag(g,'Döneme bağlanan iş bedeli yok','#/musteriler/'+enc(g.cid));
    if(!g.costs.length&&!g.flags.length)flag(g,'Bağlı maliyet kaydı yok','#/maliyet');
  }
  excluded.dates+=d.work_records.filter(w=>!validDate(w.date)).length;
  const agenda=index(collectionAgenda(d,{today,notes}).rows);
  const sitesView=[...groups.values()].map(g=>({...g,...summarize([g],margin)}));
  const clients=[...by(sitesView,g=>g.cid)].map(([cid,sites])=>{
    const a=agenda.get(cid);
    return {key:cid,cid,customer:sites[0].customer,sites,...summarize(sites,margin),
      due:a?.review?null:a?.parts.late||0,review:!!a?.review,balance:a?.invalid?null:a?.total||0};
  });
  // Önceki dönemden sarkan vadeyi dönem kârına katmadan müşteri listesinde tut.
  const seen=new Set(clients.map(c=>c.cid));
  for(const a of agenda.values()){
    if(seen.has(a.id)||a.review||!(a.parts.late>0))continue;
    clients.push({key:a.id,cid:a.id,customer:a.name,sites:[],...summarize([],margin),
      due:a.parts.late,review:false,balance:a.total});
  }
  return {sites:sitesView,clients,excluded,margin,from,to,today};
}
