import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as cash from '../js/cashflow-core.js';
const today='2026-12-25',day2='2026-12-26',day4='2026-12-28',day8='2027-01-01';
const note=(promise_amount,promise_date=day4)=>({promise_amount,promise_date});
const fixture=()=>({
 customers:[{id:'c',name:'TEST Yapı'}],
 cari_movements:[{id:'m',date:today,type:'Hakedis',ref_id:'h',customer_id:'c',amount:100000}],
 suppliers:[{id:'s',name:'TEST Akaryakıt'}],
 payables:[{id:'p',date:today,party_type:'supplier',party_id:'s',gross_total:80000,due_date:day2,status:'Onaylandı'}]
});
const forecast=(d=fixture(),opts={})=>cash.cashForecast(d,{today,cashOnHand:50000,notes:{c:note(100000)},...opts});
const scenario=(F,opts)=>cash.cashScenario(F,{days:7,...opts});
test('Boş söz veya bakiyeyi geçen söz tahsilat değildir',()=>{
 for (const amount of ['',0,100001,'bozuk']) {
   const f=forecast(fixture(),{notes:{c:note(amount)}});
   assert.equal(f.totals.inSure,0);
   assert.equal(f.complete,false);
 }
});
test('Taksitte kalan tutar geçerlidir, aynı söz ve kısmi tahsilat iki kez sayılmaz',()=>{
 const d=fixture();
 d.hakedis=[{id:'h',customer_id:'c',status:'Kesinleşti',grand_total:100000,items:[]}];
 d.receivable_plans=[{id:'plan',customer_id:'c',hakedis_id:'h',installments:[{id:'a',due_date:day2,amount:40000},{id:'b',due_date:day8,amount:60000}]}];
 d.cari_movements.push({id:'t',date:today,customer_id:'c',amount:-10000,type:'Tahsilat'});
 d.cash_records=[{id:'k',date:today,customer_id:'c',cash_type:'Müşteriden Para Alındı',cash_status:'PERSONELDE',amount:10000}];
 d.settlement_allocations=[{id:'s',plan_id:'plan',installment_id:'a',receipt_id:'k',date:today,amount:10000}];
 const f=forecast(d);
 assert.equal(f.weeks[0].inSure,30000);assert.equal(f.weeks[1].inSure,60000);
 assert.equal(f.totals.inEst,0);
 d.settlement_allocations=[];
 assert.equal(forecast(d).totals.inSure,0);
});
test('Hafta sonu artıda olsa da aradaki ilk açık ve en düşük gün bulunur',()=>{
 const f=forecast(),s=scenario(f);
 assert.equal(s.closing,70000);assert.equal(s.low.date,day2);assert.equal(s.firstGap.balance,-30000);
 assert.equal(s.income,100000);assert.equal(s.out,80000);
});
test('Gecikme, tahsilat oranı ve ek ödeme bir arada, hiçbir kaynak değişmez',()=>{
 const d=fixture(), f=forecast(d),before=structuredClone({d,f});
 const s=scenario(f,{rate:50,delay:{index:0,amount:30000,date:day8},extra:{amount:20000,date:day4}});
 assert.equal(s.income,35000);assert.equal(s.closing,-15000);assert.equal(s.out,100000);
 assert.equal(scenario(f,{rate:0}).closing,-30000);assert.deepEqual({d,f},before);
 assert.equal(scenario(f).closing,70000);
});
test('Gecikmiş sözü güncel kasaya taşıma, tarihsiz geliri varsayma',()=>{
 const f=forecast(fixture(),{notes:{c:note(50000,'2026-12-01')}});
 assert.equal(scenario(f).income,0);assert.equal(scenario(f,{includeLate:true}).income,50000);
 assert.equal(scenario(forecast(fixture(),{notes:{}})).income,0);
});
test('Bilinmeyen başlangıç, açık ve kapanış için sıfır varsayılmaz',()=>{
 const s=scenario(forecast(fixture(),{cashOnHand:null}));
 assert.equal(s.closing,null);assert.equal(s.low,null);assert.equal(s.firstGap,null);
});
test('Tarih ve miktar sınırları, sahte senaryo yok',()=>{
 const f=forecast();
 for(const o of [{days:36},{days:0},{rate:-1},{rate:101},{extra:{amount:-5,date:today}},{extra:{amount:5,date:day8}},{delay:{index:9,date:day8,amount:1}},{delay:{index:0,date:today,amount:1}},{delay:{index:0,date:day8,amount:100001}}]) assert.throws(()=>scenario(f,o));
});
test('Kuruşlar oran hesabında kaybolmaz, dönem sonu dahil, sonraki gün hariç',()=>{
 const d=fixture();
 d.instruments=['2026-12-30','2026-12-31','2027-01-01'].map((due_date,i)=>({id:'q'+i,kind:'Çek',direction:'Alınan',status:'Portföyde',due_date,amount:0.01}));
 const f=forecast(d,{notes:{},cashOnHand:0});
 const s=scenario(f,{rate:50});
 assert.equal(s.income,0.01);assert.equal(s.closing,-79999.99);assert.equal(s.calendar.length,7);
 assert.equal(scenario(f,{days:8}).income,0.03);
});
test('Dönem içinde kısmi erteleme günü değiştirir, toplamı değiştirmez',()=>{
 const f=forecast();
 const s=scenario(f,{delay:{index:0,amount:75000,date:'2026-12-31'}});
 assert.equal(s.calendar[3].income,25000);assert.equal(s.calendar[6].income,75000);
 assert.equal(s.closing,scenario(f).closing);
});
test('Çek ve aynı müşteri sözü açık bakiye sınırında kalır',()=>{
 const d=fixture();
 d.instruments=[{id:'q',kind:'Çek',direction:'Alınan',status:'Portföyde',party_type:'customer',party_id:'c',due_date:day4,amount:50000}];
 const f=forecast(d);
 assert.equal(scenario(f).income,100000);assert.equal(f.complete,false);
});
