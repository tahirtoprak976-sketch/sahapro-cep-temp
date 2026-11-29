// Approved fuel-only freight and actual customer fuel, with internal transfers counted once.
import{stableStringify,isActive,newRecord,normKey}from'./core.js';
import{fuelRulesOf,applyFuelPay,fuelAllowance}from'./assistant-rules.js';
import{readHistoryPackage,prepareHistory,initialHistoryChoices,validHistoryDate}from'./history-core.js';
import{vehicleTypeInfo}from'./vehicle-type-core.js';
export const BARTER_FORMAT='SAHAPRO_FUEL_BARTER_V1',BARTER_PREFIX='fuel-barter:';
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s);
const text=(s,max=200)=>typeof s==='string'&&s.trim().length>0&&s.length<=max;
const liters=n=>typeof n==='number'&&Number.isFinite(n)&&n>0&&n<=1e6&&Math.abs(n*10-Math.round(n*10))<1e-7;
const round=n=>Math.round(n*10)/10;
const fail=s=>{throw Error(s);};
export function readBarterPacket(p,{now=Date.now()}={}){
 if(typeof p==='string')p=JSON.parse(p);
 if(!exact(p,['format','id','approved','customer','rule','works','receipts','transfers'])||p.format!==BARTER_FORMAT||!uuid(p.id)||!text(p.customer)||!exact(p.approved,['confirmed','at','summary'])||p.approved.confirmed!==true||!text(p.approved.summary,2000)||!Number.isFinite(Date.parse(p.approved.at))||new Date(p.approved.at).toISOString()!==p.approved.at||Date.parse(p.approved.at)>now+300000||now-Date.parse(p.approved.at)>7*86400000)fail('Mazot karşılığı paket onayı geçersiz');
 const pkg=readHistoryPackage(p.works);if(stableStringify(pkg)!==stableStringify(p.works)||pkg.rows.length>30||pkg.rows.some(r=>r.kind!=='work'||r.customer!==p.customer||r.unit!=='Sefer'||!Number.isInteger(r.quantity)||r.quantity<1||r.unit_price!=null||r.kdv_rate!=null||r.kdv_included!=null||['contract_included','contract_priced','internal_work','included_loading','no_charge','yard_receipt'].some(k=>Object.hasOwn(r,k))))fail('Mazot karşılığı iş kapsamı geçersiz');
 if(!p.rule||typeof p.rule!=='object'||Array.isArray(p.rule)||!text(p.rule.id)||!liters(p.rule.per)||p.rule.only_pay!==true||p.rule.unit!=='Sefer')fail('Yalnız mevcut litre/sefer ve sadece mazot ödeme kuralı desteklenir');
 if(!Array.isArray(p.receipts)||!p.receipts.length||p.receipts.length>20||!Array.isArray(p.transfers)||p.transfers.length>20)fail('Yakıt/devir kapsamı geçersiz');
 const dates=new Set(pkg.rows.map(r=>r.date));if(dates.size!==1)fail('Paket tek gün içermeli');const ids=new Set(pkg.rows.map(r=>r.row_id));
 for(const [items,fields,names]of[[p.receipts,['source_key','date','vehicle','personnel','liters','description'],['vehicle','personnel']],[p.transfers,['source_key','date','from_vehicle','from_personnel','to_vehicle','to_personnel','liters','description'],['from_vehicle','from_personnel','to_vehicle','to_personnel']]])for(const r of items){if(!exact(r,fields)||!text(r.source_key,120)||ids.has(r.source_key)||!validHistoryDate(r.date)||!dates.has(r.date)||!liters(r.liters)||!text(r.description,2000)||names.some(n=>!text(r[n])))fail('Yakıt veya devir satırı geçersiz');ids.add(r.source_key);}
 return structuredClone(p);
}
const one=(d,s,name)=>{const a=(d[s]||[]).filter(x=>isActive(x)&&x.active!==false&&normKey(x.name)===normKey(name));if(a.length!==1)fail('Kart tek eşleşmeli: '+name);return a[0];};
const WORK_KEYS=['date','customer_id','site_id','vehicle_id','personnel_id','work_type','material','quantity','unit','dump_site_id','dump_area','quarry_id','quarry','price_snapshot','customer_fuel_allowance_l','fuel_rule_id','barter_group_id','history_source','deleted_at'];
const FUEL_KEYS=['date','vehicle_id','personnel_id','customer_id','liters','fuel_source','unit_price','total','cost_source','event_id','tank_movement_id','barter_group_id','barter_evidence','history_source','deleted_at'];
const projection=(s,r)=>Object.fromEntries((s==='work_records'?WORK_KEYS:FUEL_KEYS).map(k=>[k,k==='price_snapshot'&&r[k]?Object.fromEntries(['unit_price','amount','kdv_rate','kdv_included','price_source','fuel_liters_per_unit'].map(n=>[n,r[k][n]??null])):r[k]??null]));
export function assertBarterEdit(store,current,next){if(!['work_records','fuel_records'].includes(store)||!current?.barter_group_id&&!next?.barter_group_id)return;if(!current?.barter_group_id||stableStringify(projection(store,current))!==stableStringify(projection(store,next)))fail('Mazot karşılığı iş, alınan yakıt ve devir bağlantısı ayrı değiştirilemez.');}
export function assertBarterLink(data,link){
 if(!link||!uuid(link.packet_id)||!Array.isArray(link.records)||!link.records.length)fail('Mazot karşılığı kayıt bağlantısı eksik');
 for(const ref of link.records){const r=(data[ref.store]||[]).find(r=>r.id===ref.id);if(!r||!isActive(r)||r.barter_group_id!==link.packet_id||stableStringify(projection(ref.store,r))!==stableStringify(ref.fields))fail('Mazot karşılığı kayıt eksik veya değişmiş; yeniden yazılmaz');}
 const fuels=link.records.filter(r=>r.store==='fuel_records');if(round(fuels.reduce((n,r)=>n+r.fields.liters,0))!==link.received_liters)fail('Yakıt/devrin toplamı uyuşmuyor');
}
export function barterPlan(value,data,{now=Date.now()}={}){
 const p=readBarterPacket(value,{now}),customer=one(data,'customers',p.customer),rule=fuelRulesOf(customer).find(r=>r.id===p.rule.id);if(stableStringify(rule||null)!==stableStringify(p.rule))fail('Mazot anlaşması değişmiş; güncel kuralı kontrol edin');
 const plan=prepareHistory(p.works,initialHistoryChoices(p.works).map(c=>({...c,include:true,unpriced_confirmed:true})),data,{allowNew:false});if(!plan.ready||plan.errors.length||plan.newCards.length)fail(plan.errors.join('\n')||'İşler hazır değil');
 const works=plan.writes.work_records.map(w=>{const fa=fuelAllowance(data,w);if(!fa||fa.rule_id!==rule.id||fa.per!==rule.per||!fa.only_pay)fail('İş mevcut mazot kuralıyla eşleşmiyor');if(vehicleTypeInfo((data.vehicles||[]).find(v=>v.id===w.vehicle_id)).conflict)fail('Araç türü çelişkili');return {...applyFuelPay(data,w),barter_group_id:p.id};});
 const allocations=new Map(),get=(vehicle,personnel)=>{const v=one(data,'vehicles',vehicle),ps=one(data,'personnel',personnel);if(vehicleTypeInfo(v).conflict)fail('Araç türü çelişkili');const key=JSON.stringify([v.id,ps.id]);if(!allocations.has(key))allocations.set(key,{vehicle:v,personnel:ps,received:0,incoming:0,outgoing:0});return allocations.get(key);};
 for(const r of p.receipts)get(r.vehicle,r.personnel).received+=r.liters;
 for(const r of p.transfers){const from=get(r.from_vehicle,r.from_personnel),to=get(r.to_vehicle,r.to_personnel);if(from===to||round(from.received+from.incoming-from.outgoing)<r.liters)fail('Devir alınan yakıtı aşıyor veya aynı araca gidiyor');from.outgoing+=r.liters;to.incoming+=r.liters;}
 const receipts_total=round(p.receipts.reduce((n,r)=>n+r.liters,0)),date=p.receipts[0].date,evidence={customer_id:customer.id,external_receipts:structuredClone(p.receipts),transfers:structuredClone(p.transfers),external_total_liters:receipts_total};const fuels=[];
 for(const a of allocations.values()){const net=round(a.received+a.incoming-a.outgoing);if(!net)continue;if((data.fuel_records||[]).some(f=>isActive(f)&&f.date===date&&f.vehicle_id===a.vehicle.id&&f.fuel_source==='Müşteri Verdi'&&f.customer_id===customer.id&&Number(f.liters)===net)||(data.pending_fuel_records||[]).some(f=>isActive(f)&&f.date===date&&f.vehicle_id===a.vehicle.id&&Number(f.liters)===net))fail('Aynı gün/araç/litrede yakıt zaten var veya bekliyor');
 fuels.push(newRecord({date,vehicle_id:a.vehicle.id,personnel_id:a.personnel.id,customer_id:customer.id,liters:net,fuel_source:'Müşteri Verdi',unit_price:null,total:null,cost_source:'Mazot karşılığı · bedel belirtilmedi',receipt:'Hayır',event_id:crypto.randomUUID(),barter_group_id:p.id,barter_evidence:evidence,history_source:{row_id:'barter-'+p.id+'-'+a.vehicle.id,original_row:{received_liters:a.received,transfer_in:a.incoming,transfer_out:a.outgoing,net_liters:net},imported_at:new Date(now).toISOString()},description:`${customer.name}: doğrudan ${round(a.received)} L; araç devri +${round(a.incoming)} / −${round(a.outgoing)} L; net ${net} L. Devir ikinci alım değildir; tutar/fiş teyitsiz.`}));}
 if(round(fuels.reduce((n,f)=>n+f.liters,0))!==receipts_total)fail('Yakıt dağılımı dış alımla uyuşmuyor');
 const earned=round(works.reduce((n,w)=>n+w.customer_fuel_allowance_l,0));const writes={work_records:works,fuel_records:fuels};const link={packet_id:p.id,customer_id:customer.id,earned_liters:earned,received_liters:receipts_total,period_difference_liters:round(earned-receipts_total),evidence,records:Object.entries(writes).flatMap(([store,rows])=>rows.map(r=>({store,id:r.id,fields:projection(store,r)})))};return{packet:p,writes,link};
}
export function validateBarterRestore(current,incoming,replace,currentMeta=[]){
 const merge=(a,b,key='id')=>{const m=new Map(a.map(r=>[r[key],r]));for(const r of b)if(replace||!m.has(r[key]))m.set(r[key],r);return [...m.values()];};
 for(const m of incoming.meta||[]){const old=currentMeta.find(x=>x.key===m.key);if(m.key?.startsWith(BARTER_PREFIX)&&old&&stableStringify(old.value)!==stableStringify(m.value))fail('Mazot karşılığı bağlantı yedekle değiştirilemez');}
 const data={work_records:merge(current.work_records||[],incoming.data?.work_records||[]),fuel_records:merge(current.fuel_records||[],incoming.data?.fuel_records||[])};const links=merge(currentMeta,incoming.meta||[],'key').filter(m=>m.key?.startsWith(BARTER_PREFIX));for(const m of links)assertBarterLink(data,m.value);for(const [store,rows]of Object.entries(data))for(const r of rows.filter(r=>r.barter_group_id))if(links.filter(m=>m.value.records.some(x=>x.store===store&&x.id===r.id)).length!==1)fail('Mazot karşılığı yakıt/iş bağlantısı yedekte eksik veya tekrarlı');
}
