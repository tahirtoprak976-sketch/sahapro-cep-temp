// Read-only litre accounting. Historical allowances are snapshots, never rules.
import {isActive,todayStr,stableStringify} from './core.js';
import {validDate} from './driver-delivery.js';
import {fuelReceiptQuality} from './fuel-receipt-source.js';
const scale=1000;
const quantity=v=>v!==null&&v!==''&&typeof v!=='boolean'&&Number.isFinite(Number(v))&&Number(v)>0&&Number.isSafeInteger(Math.round(Number(v)*scale))&&Math.abs(Number(v)*scale-Math.round(Number(v)*scale))<1e-6?Math.round(Number(v)*scale):null;
export function customerFuelStatement(d,customerId,{from='',to='',today=todayStr(),sources={},customerIds=null}={}){
 if(!validDate(today)||from&&!validDate(from)||to&&!validDate(to)||from&&from>(to||today))throw Error('Geçerli mazot ekstresi başlangıç/bitiş tarihi seçin; başlangıç bitişten sonra olamaz.');
 const ids=new Set(customerIds||[customerId]),rows=[],quality_issues=[],seen=new Map();
 const add=(store,r,value,earned)=>{
  const identity=r.id?store+':'+r.id:null,serialized=stableStringify(r);
  if(identity&&seen.has(identity)){if(seen.get(identity)!==serialized)quality_issues.push({code:'CONFLICTING_SOURCE',store,id:r.id,date:r.date});return;}
  if(identity)seen.set(identity,serialized);
  const amount=quantity(value),dateOK=validDate(r.date);
  if(amount===null||!dateOK)quality_issues.push({code:!dateOK?'INVALID_DATE':'INVALID_LITERS',store,id:r.id||'',date:dateOK?r.date:null});
  const trip=earned&&r.unit==='Sefer'?quantity(r.quantity):0;
  if(earned&&r.unit==='Sefer'&&trip===null)quality_issues.push({code:'INVALID_QUANTITY',store,id:r.id||'',date:dateOK?r.date:null});
  rows.push({id:r.id||'',store,date:dateOK?r.date:'',customer_id:r.customer_id,vehicle_id:r.vehicle_id||null,earned_l:earned&&amount!==null?amount/scale:0,received_l:!earned&&amount!==null?amount/scale:0,trips:trip===null?null:trip/scale,unit:r.unit||'',quantity:earned?r.quantity:null,work_type:earned?r.work_type||'':'',material:earned?r.material||'':'',dump_area:earned?r.dump_area||'':'',target:earned?'work':store==='fuel_records'?'vehicle':'tank',valid:amount!==null&&dateOK,sort_key:identity||serialized});
 };
 for(const w of (sources.works??d.work_records??[]).filter(isActive).filter(r=>ids.has(r.customer_id)))if(w.customer_fuel_allowance_l!=null)add('work_records',w,w.customer_fuel_allowance_l,true);
 for(const f of (sources.fuel??d.fuel_records??[]).filter(isActive).filter(r=>ids.has(r.customer_id)&&r.fuel_source==='Müşteri Verdi'))add('fuel_records',f,f.liters,false);
 for(const m of (sources.tank??d.fuel_tank_movements??[]).filter(isActive).filter(r=>ids.has(r.customer_id)&&r.move_type==='GİRİŞ'))add('fuel_tank_movements',m,m.liters,false);
 quality_issues.push(...fuelReceiptQuality({...d,fuel_records:sources.fuel??d.fuel_records,fuel_tank_movements:sources.tank??d.fuel_tank_movements},ids));
 rows.sort((a,b)=>a.date.localeCompare(b.date)||(a.target==='work'?0:1)-(b.target==='work'?0:1)||a.sort_key.localeCompare(b.sort_key));
 const end=to||today,inPeriod=r=>(!from||r.date>=from)&&r.date<=end;
 const sum=(list,key)=>list.reduce((n,r)=>n+Math.round(r[key]*scale),0);
 const invalid=predicate=>quality_issues.some(q=>!q.date||predicate(q.date));
 const openingRows=rows.filter(r=>r.valid&&from&&r.date<from),period=rows.filter(r=>r.date&&inPeriod(r)),current=rows.filter(r=>r.valid&&r.date<=today);
 const opening=sum(openingRows,'earned_l')-sum(openingRows,'received_l'),earned=sum(period,'earned_l'),received=sum(period,'received_l');
 let running=from&&invalid(date=>date<from)?null:opening;
 const dated_rows=period.map(r=>{running=running===null||!r.valid||invalid(date=>date<=r.date)?null:running+Math.round((r.earned_l-r.received_l)*scale);return {...r,balance_l:running===null?null:running/scale};});
 const periodBad=invalid(date=>(!from||date>=from)&&date<=end),openingBad=!!from&&invalid(date=>date<from),currentBad=invalid(date=>date<=today);
 return {opening_balance_l:openingBad?null:opening/scale,period_earned_l:periodBad?null:earned/scale,period_received_l:periodBad?null:received/scale,period_difference_l:periodBad?null:(earned-received)/scale,closing_balance_l:openingBad||periodBad?null:(opening+earned-received)/scale,current_earned_l:currentBad?null:sum(current,'earned_l')/scale,current_received_l:currentBad?null:sum(current,'received_l')/scale,current_trips:currentBad?null:current.reduce((n,r)=>n+Math.round((r.trips||0)*scale),0)/scale,current_balance_l:currentBad?null:(sum(current,'earned_l')-sum(current,'received_l'))/scale,period_trips:period.some(r=>r.trips===null)?null:period.reduce((n,r)=>n+Math.round((r.trips||0)*scale),0)/scale,dated_rows,as_of_date:today,from,to:end,quality_issues,all_rows:rows};
}
export const fuelLitersText=n=>n==null?'Doğrulanamadı':Number(n).toLocaleString('tr-TR',{maximumFractionDigits:3})+' L';
export function fuelStatementSummary(s){return [['Dönem başı devir',s.opening_balance_l],['Dönem hak edilen',s.period_earned_l],['Dönem teslimatı',s.period_received_l],['Dönem sonu alacağı',s.closing_balance_l],['Güncel hak edilen',s.current_earned_l],['Güncel teslimat',s.current_received_l],['Güncel alacağı',s.current_balance_l]].map(([label,n])=>[label,fuelLitersText(n)]).concat([['Dönem sefer sayısı',s.period_trips==null?'Doğrulanamadı':String(s.period_trips)],['Toplam sefer (güncel)',s.current_trips==null?'Doğrulanamadı':String(s.current_trips)],['Güncel hesap tarihi',s.as_of_date.split('-').reverse().join('.')]]);}
