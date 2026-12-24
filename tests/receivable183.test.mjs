import test from 'node:test';
import assert from 'node:assert/strict';
import * as collect from '../js/collection-agenda.js';
import {receivables,reminderText} from '../js/collect-core.js';
const today='2026-12-24',tomorrow='2026-12-25', prior='2026-12-01';
const customers=[{id:'a',name:'TEST İş'},{id:'b',name:'TEST İkinci',parent_customer_id:'a'},{id:'x',name:'TEST Depo',internal:true}];
const movement=(customer_id,id,amount,date=prior)=>({id,customer_id,amount,date,type:amount<0?'Tahsilat':'Duzeltme'});
const data=()=>({customers,cari_movements:[movement('a','m',1000.12),movement('a','p',-100),movement('b','n',200),movement('x','x',500)]});
const model=(d,notes={})=>collect.collectionAgenda(d,{today,notes});
const note=(promise_date,promise_amount)=>({promise_date,promise_amount});

test('Son uyarıda yapılmamış hatırlatmalar ve bütün tutar için gecikme iddiası yok',()=>{
 const row=receivables(data(),{today}).rows[0];
 assert.doesNotMatch(reminderText(row,{tone:'son'}),/Birkaç kez|ödemeniz 23 gündür/);
});
test('Bugünün takibi ileri tarihli para, iç müşteri ve silinen kaydı içermez',()=>{
 const d=data();d.cari_movements.push(movement('a','later',-600,tomorrow),{...movement('a','gone',777),deleted_at:today});
 const before=structuredClone(d),m=model(d,{a:note(today,500),b:note(prior,200)});
 assert.deepEqual(d,before);
 assert.equal(m.total,1100.12);assert.equal(m.sums.today,500);assert.equal(m.sums.late,200);
 assert.equal(m.sums.undated,400.12);assert.equal(m.rows[0].id,'b');
 assert.equal(m.rows[0].parent,'TEST İş');
 assert.equal(m.rows[1].future,true);
});
test('Plan ve söz çakışırken kısmi tahsilat tek defa düşer, taksitler günlerine ayrılır',()=>{
 const d=data();d.cari_movements[0]={...d.cari_movements[0],type:'Hakedis',ref_id:'h'};
 d.hakedis=[{id:'h',customer_id:'a',status:'Kesinleşti',grand_total:1000.12,items:[]}];
 d.receivable_plans=[{id:'p',customer_id:'a',hakedis_id:'h',installments:[{id:'i',due_date:prior,amount:500},{id:'j',due_date:tomorrow,amount:500.12}]}];
 d.cash_records=[{id:'k',customer_id:'a',cash_type:'Müşteriden Para Alındı',cash_status:'PERSONELDE',date:today,amount:100}];
 d.settlement_allocations=[{id:'s',plan_id:'p',installment_id:'i',receipt_id:'k',date:today,amount:100}];
 const m=model(d,{a:note(today,550)});
 assert.equal(m.sums.late,400);assert.equal(m.sums.soon,500.12);assert.equal(m.sums.today,0);
 assert.equal(m.total,1100.12);assert.equal(m.rows.find(x=>x.id==='a').schedule.length,2);
 d.settlement_allocations=[];
 assert.equal(model(d).sums.review,900.12);
});
test('Tarihsiz açık iş gecikme sayılmaz, söz bakiyeyi aşınca varsayımla tahsilat üretilmez',()=>{
 const m=model(data(),{a:note(prior,1000)});
 assert.equal(m.sums.late,0);assert.equal(m.sums.review,900.12);assert.equal(m.sums.undated,200);
 assert.equal(model(data(),{a:note('2026-02-30',50)}).sums.review,900.12);
 assert.equal(model(data(),{a:note(prior,'')}).sums.review,900.12);
});
test('Kapanmış hesaptaki söz incelemeye gider, müşteriler arası mahsup yok',()=>{
 const d=data();d.cari_movements.push(movement('a','extra',-950,today));
 const notes={a:note(today,100)};
 const m=model(d,notes);assert.equal(m.total,200);assert.equal(m.sums.today,0);
 assert.equal(m.rows.find(x=>x.id==='a').advance,49.88);
 assert.equal(m.rows.find(x=>x.id==='a').review,true);assert.equal(notes.a.promise_amount,100);
});
test('Söz girişi Türkçe tutarları kuruşla denetler, sıfır ve taşma kabul edilmez',()=>{
 for(const value of ['0','','-5','12,345','1e4','2.500,01'])assert.throws(()=>collect.promisePatch(today,value,'',2500));
 assert.throws(()=>collect.promisePatch('2026-02-29','12','',2500));
 assert.deepEqual(collect.promisePatch(today,'2.499,98',' TEST ',2500),{...note(today,2499.98),note:'TEST'});
});
test('Aynı müşteri eşzamanlı düzenlenirse uyar, başka müşteri notunu koru',()=>{
 const a={...note(today,350),reminded_at:'2026-12-23T22:00:00Z'},b=note(tomorrow,40);
 const update=collect.updateCollectionNote({a,b},'a',a,{promise_amount:200});
 assert.equal(update.a.reminded_at,a.reminded_at);assert.deepEqual(update.b,b);
 assert.throws(()=>collect.updateCollectionNote(update,'a',a,{promise_amount:100}));
 assert.equal(a.promise_amount,350);
});
test('Bütün vade dilimleri kuruşu kuruşuna açık tutara eşit, yedinci gün dahil',()=>{
 const d=data();
 const m=model(d,{a:note('2026-12-31',333.17),b:note('2027-01-01',100)});
 assert.equal(m.sums.soon,333.17);
 assert.equal(m.sums.later,100);
 assert.equal(m.sums.undated,666.95);
 assert.equal(Object.values(m.sums).reduce((n,v)=>n+Math.round(100*v),0),110012);
});
test('Tam ödeme sonrası kasaya teslim beklenirken yeni borç veya yeni tahsilat görünmez',()=>{
 const d=data();
 d.cari_movements.push(movement('b','settled',-200,today));
 d.cash_records=[{id:'k',customer_id:'b',cash_type:'Müşteriden Para Alındı',amount:200,date:today,cash_status:'TESLIM_BILDIRILDI'}];
 const r=model(d).rows.find(row=>row.id==='b');
 assert.equal(r.total,0);
 assert.equal(r.held.length,1);
 assert.equal(r.review,true);
 d.cash_records[0].cash_status='KASADA';
 assert.equal(model(d).rows.some(row=>row.id==='b'),false);
});
test('Bozuk hareket tarihi cari incelemesi ister, söz geçerli vade sayılmaz',()=>{
 const d=data();
 d.cari_movements.push(movement('b','bad',-100,'2026-13-01'));
 const m=model(d,{b:note(today,100)});
 assert.equal(m.sums.today,0);
 assert.equal(m.rows.find(r=>r.id==='b').invalid,true);
});
