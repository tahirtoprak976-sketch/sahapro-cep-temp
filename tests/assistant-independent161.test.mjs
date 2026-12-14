import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePlan} from '../js/assistant-core.js';
import {withBusinessRules} from '../js/assistant-business-rules.js';
import {assistantQuestions} from '../js/assistant-questions.js';
import {offlinePlan} from '../js/offline-whatsapp.js';
import {sourceProof} from '../js/assistant-source-context.js';
const today='2026-11-04',rules=withBusinessRules('',{yardIsOwn:true,sundayPersonnelNote:true});
function data(){return {customers:[{id:'TEST_SCOPE_C',name:'TEST Atlas'},{id:'TEST_SCOPE_D',name:'TEST Kutup'}],personnel:[{id:'TEST_SCOPE_P',name:'TEST Şoför Bir',vehicle_id:'TEST_SCOPE_V'},{id:'TEST_SCOPE_Q',name:'TEST Şoför İki',vehicle_id:'TEST_SCOPE_W'}],vehicles:[{id:'TEST_SCOPE_V',name:'TEST JCB Bir',type:'JCB',plate:'35 TST 161',assignee_id:'TEST_SCOPE_P'},{id:'TEST_SCOPE_W',name:'TEST Manitou İki',type:'Manitou',assignee_id:'TEST_SCOPE_Q'}],sites:[{id:'TEST_SCOPE_S',name:'TEST Kuzey Şantiye',customer_id:'TEST_SCOPE_C'}],dump_sites:[{id:'TEST_SCOPE_Y',name:'TEST Depo',own_yard:true},{id:'TEST_SCOPE_Z',name:'TEST Uzak Döküm'}],aliases:[],work_records:[],fuel_records:[],quarries:[],price_book:[],fuel_tank_movements:[{id:'TEST_SCOPE_STOCK',date:'2026-01-01',move_type:'GİRİŞ',liters:1000}]};}
const parse=(message,plan={works:[],fuel:[]},d=data())=>validatePlan(plan,{message,d,today,rules});
test('independent registry: same quantity by different drivers is independent',()=>{
 const rows=parse('[04/11/2026 18:00] TEST Şoför Bir: TEST Atlas 2 sefer hafriyat TEST Depo\n[04/11/2026 18:01] TEST Şoför İki: TEST Atlas 2 sefer hafriyat TEST Depo').works;
 assert.equal(rows.length,2);assert.equal(new Set(rows.map(x=>x.personnel_id)).size,2);assert.equal(rows.reduce((n,x)=>n+x.quantity,0),4);
});
test('independent registry: dates and litres are separate numerical roles',()=>{
 const rows=parse('[04/11/2026 18:00] TEST Şoför Bir: 03.11.2026 TEST JCB Bir TEST Atlas tam gün çalışma; depodan 7lt mazot aldım');
 assert.equal(rows.works.length,1);assert.equal(rows.works[0].quantity,1);assert.equal(rows.works[0].unit,'Yevmiye');assert.equal(rows.works[0].date,'2026-11-03');assert.equal(rows.fuel[0].liters,7);
});
test('independent registry: a tank loaded as cargo is not fuel intake',()=>{
 const rows=parse('[04/11/2026 18:00] TEST Şoför İki: TEST Atlas 1 saat mazot tankı yüklendi');assert.equal(rows.works.length,1);assert.equal(rows.fuel.length,0);
});
test('independent registry: different explicit vehicles form different cards',()=>{
 const rows=parse('[04/11/2026 18:00] TEST Şoför Bir: TEST JCB Bir TEST Atlas 1 saat çalışma\nTEST Manitou İki TEST Kutup 2 saat çalışma').works;
 assert.equal(rows.length,2);assert.deepEqual(rows.map(x=>x.vehicle_id),['TEST_SCOPE_V','TEST_SCOPE_W']);assert.deepEqual(rows.map(x=>x.customer_id),['TEST_SCOPE_C','TEST_SCOPE_D']);
});
test('independent registry: source IDs cannot be copied into serialized drafts',()=>{
 const row=parse('[04/11/2026 18:00] TEST Şoför Bir: TEST Atlas 1 saat çalışma').works[0];assert(sourceProof(row).candidateId);assert(!JSON.stringify(row).includes(sourceProof(row).candidateId));
});
test('independent registry: question groups do not cross offline message blocks',()=>{
 const out=offlinePlan('[03/11/2026 18:00] TEST Şoför Bir: TEST İsimsiz Yer 1 saat çalışma\n[04/11/2026 18:00] TEST Şoför Bir: TEST İsimsiz Yer 2 saat çalışma',{d:data(),today,rules});
 assert.equal(out.works.length,2);
 const rows=out.works.map((r,index)=>({kind:'work',index,missing:['customer'],fields:{customer:''},r:{...r,unknownCustomerLabel:'TEST İsimsiz Yer'}}));
 const q=assistantQuestions(rows).filter(x=>x.field==='customer');assert.equal(q.length,2);
});
