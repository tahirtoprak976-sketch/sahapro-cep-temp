import test from 'node:test';
import assert from 'node:assert/strict';
import {WORK_UNITS} from '../js/core.js';
import {jobReport} from '../js/job-core.js';
import {jobCosts} from '../js/job-cost.js';
import {dashboardHtml} from '../js/job-dash.js';
import {quoteFor, quoteRecord, quoteSummary, validateQuoteFill} from '../js/quote-core.js';
import {runAskTool} from '../js/day-summary.js';

const today='2026-12-10', customer_id='TEST-C';
function fixture(){
 const sites=['A','B'].map(id=>({id,customer_id,deal:{basis:'Götürü',price:10000,charge:{gross:10000},start_date:today,kdv_rate:0}}));
 return {sites, customers:[{id:customer_id,name:'TEST'}],vehicles:[{id:'v',type:'Mobil Vinç'}],personnel:[{id:'p'}],
   work_records:sites.map(s=>({id:'w'+s.id,site_id:s.id,date:today,customer_id,vehicle_id:'v',personnel_id:'p',unit:'Saat',quantity:2,price_snapshot:{price_source:'Sözleşmeye dahil',amount:0}})),
   cash_records:[{id:'c',date:today,customer_id,cash_type:'Müşteriden Para Alındı',amount:6000}],
   cari_movements:[{id:'m',date:today,customer_id,type:'Tahsilat',amount:-6000}]};
}
function view(d,i=0){
 const s=d.sites[i], rep=jobReport(d,s,{today}), c=jobCosts(d,s,rep,{today});
 return {c,html:dashboardHtml(c,rep,s.deal)};
}
test('bir ödeme iki sözleşmede ilerleme sayılmaz',()=>{
 const d=fixture(),before=structuredClone(d);
 for (const i of [0,1]){
  const {html,c}=view(d,i);
  assert.doesNotMatch(html,/Kalan ≈|Tahsilat yüzde 60/);
  assert.match(html,/Müşteri geneli/);
  assert.equal(c.paid,6000);
  assert.equal(c.sitePaid,0);
 }
 assert.deepEqual(d,before);
});
test('tek şantiye, kısmi tahsis ve geçersiz bağlantılar',()=>{
 const d=fixture();
 d.hakedis=[{id:'h',customer_id,status:'Kesinleşti',grand_total:10000,items:[{work_record_id:'wA'}]}];
 d.receivable_plans=[{id:'rp',customer_id,hakedis_id:'h',installments:[{id:'i',amount:10000}]}];
 const a={id:'a',amount:3500.25,receipt_id:'c',date:today,customer_id,plan_id:'rp',installment_id:'i'};
 d.settlement_allocations=[a];
 assert.equal(view(d).c.sitePaid,3500.25);
 assert.equal(view(d,1).c.sitePaid,0);
 for (const change of [x=>x.hakedis[0].items.push({work_record_id:'wB'}),x=>x.hakedis[0].status='İptal',
  x=>x.cash_records[0].customer_id='other',x=>x.work_records[0].deleted_at=today,x=>x.settlement_allocations.push({...a,id:'b'}),
  x=>x.settlement_allocations[0].installment_id='bad',x=>x.settlement_allocations[0].deleted_at=today,
  x=>x.cash_records[0].date='2026-12-11',x=>x.hakedis[0].site_id='B']){
   const x=structuredClone(d);change(x);assert.equal(view(x).c.sitePaid,0,String(change));
 }
});
test('bilinmeyen maliyet sıfır kâr hesabına girmez',()=>{
 const d=fixture();
 for(const key of ['profit','profitPerM3','margin'])assert.equal(view(d).c[key],null);
 assert.doesNotMatch(view(d).html,/Kârda|Zararda|%100/);
 d.personnel[0].salary=52000;
 d.fuel_records=[{id:'f',vehicle_id:'v',date:today,liters:40}];
 assert.equal(view(d).c.profit,null);
 d.fuel_records[0].unit_price=50;d.fuel_records[0].total=2000;
 assert.ok(view(d).c.profit>0);
 d.personnel[0].salary=null;assert.equal(view(d).c.profit,null);
 d.work_records=[];assert.equal(view(d).c.profit,null);
});
test('altı birim ve tanınmayan birim',()=>{
 for(const unit of WORK_UNITS){
  const x=validateQuoteFill({unit,quantity:2},{d:{},message:'2 '+unit,numbers:new Set([2])});
  assert.equal(x.fill.unit,unit);
  assert.equal(runAskTool({},'quote_price',{unit},today).birim,unit);
 }
 assert.ok(validateQuoteFill({unit:'koli'},{d:{}}).issues.length);
 assert.ok(runAskTool({},'quote_price',{unit:'koli'},today).error);
});
test('eksik tekliften kâr, zarar sınırı veya mazot şartı doğmaz',()=>{
 const f={unit:'Saat',quantity:2,extra:1000,margin:20,kdv:0};
 for(const missing of [{},{fuel_by:'company'},{unit:'Adet',fuel_by:'company'},{unit:'koli',fuel_by:'customer'},{unit:'Adet',quantity:1.5,fuel_by:'customer'}]){
  const q=quoteFor({}, {...f,...missing},{today});
  assert.equal(q.calc.floor,null);assert.equal(q.calc.profitTotal,null);assert.equal(q.calc.suggest,null);
  assert.throws(()=>quoteRecord({},q));
 }
 const q=quoteFor({},{...f,fuel_by:'customer',fuel_l:99,fuel_price:10},{today});
 assert.equal(q.calc.suggest,1200);assert.match(quoteRecord({},q).fuel_terms,/müşteri/i);
 assert.equal(quoteSummary({},q).zarar_siniri_TL,1000);
 const own=quoteFor({},{...f,fuel_by:'company',fuel_l:10,fuel_price:50},{today});
 assert.equal(own.calc.suggest,1800);assert.equal(quoteRecord({},own).fuel_terms,'Mazot dahil');
});
test('hedef marj, teklifin kaydedilen kuruş toplamı ve asistan sınırları',async()=>{
 const {calcQuoteTotals}=await import('../js/core.js');
 const f={unit:'Adet',quantity:2,extra:1000,margin:20,margin_mode:'target',fuel_by:'customer',kdv:20};
 const q=quoteFor({},f,{today});
 assert.equal(q.calc.suggest,1250);
 assert.equal(q.calc.total,calcQuoteTotals(quoteRecord({},q)).grand);
 assert.equal(q.calc.total,2500.01);
 for(const v of [-1,100,110,NaN])assert.equal(quoteFor({},{...f,margin:v},{today}).calc.suggest,null);
 const res=runAskTool({},'quote_price',{unit:'Adet',quantity:2},today,{},{
   quoteSettings:{extra:{Adet:1000}},requireCompleteQuote:true});
 assert.equal(res.onerilen_birim_KDV_dahil_TL,null);
 assert.equal(res.zarar_siniri_TL,null);
 assert.equal(quoteFor({},{...f,unit:'Ton',fuel_by:'company'},{today}).calc.suggest,null);
});
