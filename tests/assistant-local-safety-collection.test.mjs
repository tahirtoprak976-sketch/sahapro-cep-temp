import assert from 'node:assert/strict';
import {test} from 'node:test';
import {validateExtras} from '../js/assistant-core.js';
import {localCandidates} from '../js/assistant-fallback.js';
import {prepareHybrid,runHybrid} from '../js/assistant-hybrid.js';
import {localCollectionPlan,parseLocalCollection} from '../js/assistant-workflow.js';
import {offlinePlan} from '../js/offline-whatsapp.js';

const today='2026-12-24';
const d={
 customers:[{id:'C1',name:'TEST Kuzey'},{id:'C2',name:'TEST Güney'}],
 personnel:[{id:'P1',name:'Test Şoför',vehicle_id:'V1'}],
 vehicles:[{id:'V1',name:'TEST Kamyon',type:'Kamyon',assignee_id:'P1'}],
 aliases:[{alias:'Kuzey',target_type:'customer',target_id:'C1'}],
 fuel_tank_movements:[{date:today,move_type:'GİRİŞ',liters:500}],
};
const options={d,today};
const message=(work,fuel)=>`[24/12/2026 18:00] Test Şoför: ${work}\n[24/12/2026 18:02] Test Şoför: ${fuel}`;
const work='TEST Kuzey için TEST Kamyon ile 3 sefer hafriyat taşıdım.';
const depot='TEST Kamyon için depo tankından 25 litre mazot aldım.';

test('negative work and fuel do not produce draft cards or a model request',async()=>{
 const text=message('TEST Kuzey için TEST Kamyon ile 3 sefer hafriyat taşımadım.','TEST Kamyon için depodan 25 litre mazot almadım.');
 const v=await runHybrid(prepareHybrid(text,options),{assist:()=>assert.fail('negative lines are not sent')});
 assert.deepEqual(v.works,[]);
 assert.deepEqual(v.fuel,[]);
 assert.equal(v._hybridCoverage.filter(line=>line.state==='unresolved').length,0);
 assert.deepEqual(localCandidates(text,d,today),{works:[],fuel:[]});
});

test('a positive work correction survives independently of negative fuel',()=>{
 const v=offlinePlan(message('TEST Kuzey için TEST Kamyon ile 5 değil 3 sefer hafriyat taşıdım.','TEST Kamyon için 25 litre mazot alınmadı.'),options);
 assert.deepEqual(v.works.map(row=>row.quantity),[3]);
 assert.deepEqual(v.fuel,[]);
});

test('depot, customer and unspecified fuel sources are distinct',()=>{
 const depotDraft=offlinePlan(message(work,depot),options).fuel;
 assert.deepEqual(depotDraft.map(({source,liters,ok})=>[source,liters,ok]),[['Depo Tankı',25,true]]);
 const v=offlinePlan(message('TEST Kuzey, TEST Kamyon için 40 litre mazot verdi.','TEST Kamyon 18 litre mazot aldı.'),options);
 assert.deepEqual(v.fuel.map(({source,customer_id,liters,ok})=>[source,customer_id,liters,ok]),[
  ['Müşteri Verdi','C1',40,true],[null,null,18,false],
 ]);
});

test('depot receipt and outbound customer delivery are excluded from consumption',()=>{
 const v=offlinePlan(message('Depoya 120 litre mazot aldık.','TEST Güney müşterisine 20 litre mazot verdik.'),options);
 assert.deepEqual(v.fuel,[]);
});

test('customer benefitting from a job is not assumed to be the fuel supplier',()=>{
 const v=offlinePlan(message(work,'TEST Kuzey için bir çalışan TEST Kamyona 20 litre mazot verdi.'),options);
 assert(v.fuel.every(row=>row.source!=='Müşteri Verdi'||row.customer_id!=='C1'));
});

test('local collection prepares an unchecked exact-client draft and requires the payment method',()=>{
 const text='Kuzey için 1.234,56 TL tahsilat hazırla';
 const request=parseLocalCollection(text);
 const plan=localCollectionPlan(request,d,today);
 const [row]=validateExtras(plan,{...options,message:text,requireCollectionMethod:true}).collections;
 assert.deepEqual([row.customer_id,row.amount,row.method,row.ok,row.okData],['C1',1234.56,null,false,false]);
 assert(row.issues.includes('Ödeme şeklini seçin.'));
 const ambiguous={...d,aliases:[...d.aliases,{alias:'Kuzey',target_type:'customer',target_id:'C2'}]};
 assert.equal(localCollectionPlan(request,ambiguous,today).collections[0].customer_id,null);
 for(const rejected of ['Kuzey yarın 1.000 TL ödeyecek','Kuzey için 0 TL tahsilat hazırla','Kuzey için 500 TL ve 200 TL tahsilat hazırla']){
  assert.equal(parseLocalCollection(rejected),null);
 }
});

test('local transfer draft requires a bank and stays unchecked',()=>{
 const text='TEST Kuzey için 500 TL EFT tahsilat hazırla';
 const [row]=validateExtras(localCollectionPlan(parseLocalCollection(text),d,today),{...options,message:text,requireCollectionMethod:true}).collections;
 assert.deepEqual([row.customer_id,row.amount,row.method,row.bank_account_id,row.ok],['C1',500,'Havale',null,false]);
 assert(row.issues.includes('Havale için banka hesabı seçilmeli'));
});
