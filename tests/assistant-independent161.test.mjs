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

test('ortak araç farklı personelin aynı miktardaki iki işini mükerrer yapmaz',()=>{
 const first='[04/11/2026 18:00] TEST Şoför Bir: TEST Atlas TEST JCB Bir 2 sefer hafriyat TEST Depo';
 const second='[04/11/2026 18:01] TEST Şoför İki: TEST Atlas TEST JCB Bir 2 sefer hafriyat TEST Depo';
 const d=data(), options={d,today,rules};
 d.work_records.push({...offlinePlan(first,options).works[0],id:'TEST_SAVED_FIRST'});
 const rows=offlinePlan([first,second].join('\n'),options).works;
 assert.deepEqual(rows.map(row=>row.personnel_id),['TEST_SCOPE_P','TEST_SCOPE_Q']);
 assert.deepEqual(rows.map(row=>Boolean(row.pasteDup)),[true,false]);
});

test('göreli tarih WhatsApp başlığına bağlıdır; başlık yoksa tarih bekler',()=>{
 const text='Dün TEST JCB Bir TEST Atlas 2 saat çalıştı.';
 const options={d:data(),today,rules};
 const [anchored]=offlinePlan('[01/11/2026 08:10] TEST Şoför Bir: '+text,options).works;
 assert.equal(anchored.date,'2026-10-31');
 const [unknown]=offlinePlan(text,options).works;
 assert.equal(unknown.date,'');
 assert.equal(unknown.fieldConfidence.date.level,'BILINMIYOR');
 assert.equal(unknown.ok,false);
});

test('toplam, varış dağılımı ve ayrıca yapılan sefer ayrı kalır',()=>{
 const text="[04/11/2026 18:00] TEST Şoför Bir: TEST Atlas TEST JCB Bir toplam 6 sefer hafriyat; 4’ü TEST Depo, 2’si TEST Uzak Döküm. Ayrıca 1 sefer TEST Depo.";
 const rows=offlinePlan(text,{d:data(),today,rules}).works;
 assert.deepEqual(rows.map(row=>row.quantity),[4,2,1]);
 assert.deepEqual(rows.map(row=>row.dump_site_id),['TEST_SCOPE_Y','TEST_SCOPE_Z','TEST_SCOPE_Y']);
});

test('çelişkili sefer dağılımı iki varış adayı olarak incelemede kalır',()=>{
 const text="[04/11/2026 18:00] TEST Şoför Bir: TEST Atlas TEST JCB Bir toplam 5 sefer hafriyat; 3’ü TEST Depo, 3’ü TEST Uzak Döküm.";
 const rows=offlinePlan(text,{d:data(),today,rules}).works;
 assert.deepEqual(rows.map(row=>row.dump_site_id),['TEST_SCOPE_Y','TEST_SCOPE_Z']);
 assert(rows.every(row=>row.quantity===null&&!row.ok&&row.issues.some(issue=>issue.includes('toplam 5 sefer'))));
});

test('şantiyeden alınan mazot açık depo kanıtı veya işletme ayarı gerektirir',()=>{
 const base='[04/11/2026 18:00] TEST Şoför Bir: TEST JCB Bir TEST Atlas ';
 const options={d:data(),today,rules:''};
 const [unknown]=offlinePlan(base+'şantiyeden 28 litre mazot aldım.',options).fuel;
 assert.equal(unknown.liters,28);
 assert.equal(unknown.source,null);
 assert.equal(unknown.sourceUncertain,true);
 assert.equal(unknown.ok,false);
 const [withoutSource]=offlinePlan(base+'28 litre mazot aldım.',options).fuel;
 assert.equal(withoutSource.source,null);
 assert.equal(withoutSource.ok,false);
 const [fromDepot]=offlinePlan(base+'şantiyeden, depodan 28 litre mazot aldım.',options).fuel;
 assert.equal(fromDepot.source,'Depo Tankı');
 const [configured]=offlinePlan(base+'şantiyeden 28 litre mazot aldım.',{...options,rules}).fuel;
 assert.equal(configured.source,'Depo Tankı');
});

test('tanınmayan gönderen veya başlıksız metin çelişkili toplamı hazır kayıt yapmaz',()=>{
 const text="04.11.2026 TEST Atlas TEST JCB Bir toplam 5 sefer hafriyat; 3'ü TEST Depo, 3'ü TEST Uzak Döküm.";
 for(const input of [text,'[04/11/2026 18:00] Bilinmeyen Gönderen: '+text]){
  const rows=offlinePlan(input,{d:data(),today,rules}).works;
  assert(rows.length>0);
  assert(rows.every(row=>!row.ok&&row.quantity===null&&!row.fieldConfidence.effective_unit_price&&row.issues.some(issue=>issue.includes('toplam 5 sefer'))));
 }
});

test('alıntı işareti ve mobil yön karakteri WhatsApp başlığını iş tarihine dönüştürmez',()=>{
 const line="[01/11/2026 08:10] TEST Şoför Bir: Dün TEST JCB Bir ile TEST Atlas’ta 2 saat çalıştım.";
 for(const prefix of ['', '> ', '\u200e> ']){
  const [row]=offlinePlan(prefix+line,{d:data(),today,rules}).works;
  assert.equal(row.date,'2026-10-31');
  assert.equal(row.quantity,2);
 }
 const [ambiguous]=offlinePlan("01.11.2026 Dün TEST JCB Bir TEST Atlas 2 saat çalıştım.",{d:data(),today,rules}).works;
 assert.equal(ambiguous.date,'');
 assert.equal(ambiguous.ok,false);
});
