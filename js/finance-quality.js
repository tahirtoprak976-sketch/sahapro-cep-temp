// Read-only financial completeness and explicit VAT bases. Never changes ledgers.
import {isActive,toKurus,fromKurus,kdvRateOf} from './core.js';
import {costRows} from './costs-core.js';
import {workAmount,missingCustomerWorkPrice,workReviewContext} from './collect-core.js';
import {workForFinancialRead,claimWorkResolution} from './hakedis-finance.js';
import {recognizedBill} from './ledger-policy.js';
import {realDate} from './work-explorer.js';
const live=(d,s)=>(d[s]||[]).filter(isActive);
const known=v=>v!==''&&v!=null&&Number.isFinite(Number(v))&&Number(v)>=0&&Number.isSafeInteger(toKurus(v));
export function explicitMoney(source,amount){
 if(!known(amount)||!source||source.kdv_unknown===true||source.vat_status==='unknown')return null;
 const net=source.net_total??source.net,tax=source.tax_total??source.kdv_total??source.tax;
 if(known(net)&&known(tax)&&Math.abs(toKurus(net)+toKurus(tax)-toKurus(amount))<=1)return {net:Number(net),tax:Number(tax),gross:Number(amount)};
 const rate=kdvRateOf(source.kdv_rate);
 if(rate==null||(rate!==0&&typeof source.kdv_included!=='boolean'))return null;
 const a=toKurus(amount),n=source.kdv_included?Math.round(a/(1+rate/100)):a,g=source.kdv_included?a:n+Math.round(n*rate/100);
 return {net:fromKurus(n),tax:fromKurus(g-n),gross:fromKurus(g)};
}
export function financeQuality(d,{from='',to,today=to,costs=null}={}){
 const inR=date=>realDate(date)&&(!from||date>=from)&&(!to||date<=to),works=live(d,'work_records').filter(w=>inR(w.date));
 const bills=live(d,'payables').filter(b=>recognizedBill(b)&&(!to||b.date<=to));
 const linkedFuel=new Set(bills.filter(b=>Number(b.gross_total)>0&&b.source_store==='fuel_records').map(b=>b.source_id));
 const unknownFuel=live(d,'fuel_records').filter(f=>inR(f.date)&&f.fuel_source!=='Müşteri Verdi'&&Number(f.liters)>0&&!(Number(f.total)>0)&&!linkedFuel.has(f.id));
 const rentLinked=new Set(bills.filter(b=>b.party_type==='contractor'&&Number(b.gross_total)>0).flatMap(b=>(b.items||[]).filter(i=>works.some(w=>w.id===i.work_record_id&&w.contractor_id===b.party_id)).map(i=>i.work_record_id)));
 const pendingRent=works.filter(w=>w.contractor_id&&!rentLinked.has(w.id));
 const periods=[...new Set([...works.map(w=>w.date.slice(0,7)),...(from&&to&&from.slice(0,7)===to.slice(0,7)?[from.slice(0,7)]:[])])];
 const payroll=live(d,'payroll_entries'),pendingPayroll=[];
 for(const period of periods)for(const p of live(d,'personnel')){
  if(p.active===false||!(Number(p.salary)>0)||p.pay_type==='Yevmiye'||(p.employment_date&&p.employment_date.slice(0,7)>period))continue;
  if(!works.some(w=>w.personnel_id===p.id)&&period!==String(today||'').slice(0,7))continue;
  if(!payroll.some(e=>e.kind==='Ücret Tahakkuku'&&e.period===period&&e.personnel_id===p.id&&(!to||e.date<=to)))pendingPayroll.push({personnel_id:p.id,period});
 }
 const ctx=workReviewContext(d),unpriced=works.filter(w=>!ctx.internal.has(w.customer_id)&&missingCustomerWorkPrice(w,ctx.billed.has(w.id)));
 const unknownExpenses=live(d,'expense_records').filter(e=>inR(e.date)&&!known(e.amount)&&!bills.some(b=>b.source_store==='expense_records'&&b.source_id===e.id&&Number(b.gross_total)>0));
 const reasons=[];const add=(code,n,label,href)=>{if(n)reasons.push({code,count:n,label,href})};
 add('expense_amount',unknownExpenses.length,'giderin tutarı eksik','#/gider');
 add('fuel_amount',unknownFuel.length,'yakıtın tutarı eksik','#/yakit');add('rental_cost',pendingRent.length,'kiralık işin maliyeti girilmemiş','#/taseron');add('payroll_accrual',pendingPayroll.length,'personel dönemi ücret tahakkuku bekliyor','#/puantaj');add('work_price',unpriced.length,'işin fiyatı eksik','#/isler?'+new URLSearchParams({f:'fiyatsiz',from,to}));
 const totals={workNet:0,workTax:0,workGross:0,costNet:0,costTax:0,costGross:0},vatUnknown=[];
 for(const w of works){const amount=workAmount(w,d);if(!(amount>0))continue;const effective=workForFinancialRead(d,w),m=claimWorkResolution(d,w).issue?null:explicitMoney(effective.price_snapshot,amount);if(!m){vatUnknown.push({store:'work_records',id:w.id});continue;}for(const[k,v]of Object.entries(m))totals['work'+k[0].toUpperCase()+k.slice(1)]+=toKurus(v);}
 const cr=costs||costRows(d,{from,to});
 for(const c of cr){
  if(!(c.amount>0))continue;
  let m=null;
  if(c.kind==='personel')m={net:c.amount,tax:0,gross:c.amount};
  else if(c.kind!=='dokum'){
   const st={gider:'expense_records',yakit:'fuel_records',bakim:'maintenance_records',esnaf:'payables'}[c.kind],src=live(d,st).find(r=>r.id===c.id);
   // Payables and fuel total are stored as total cost, never as a net unit price.
   if(src)m=explicitMoney(c.kind==='esnaf'?{...src,kdv_included:true}:src,c.amount);
  }
  if(!m){vatUnknown.push({store:c.kind,id:c.id});continue;}for(const[k,v]of Object.entries(m))totals['cost'+k[0].toUpperCase()+k.slice(1)]+=toKurus(v);
 }
 for(const k of Object.keys(totals))totals[k]=fromKurus(totals[k]);
 return {...totals,reasons,unknownExpenses,unknownFuel,pendingRent,pendingPayroll,unpriced,vatUnknown,costIncomplete:reasons.length>0,netResult:reasons.length||vatUnknown.length?null:fromKurus(toKurus(totals.workNet)-toKurus(totals.costNet))};
}
