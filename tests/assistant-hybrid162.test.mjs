import {cleanTask} from '../js/assistant-task.js';
import {test} from 'node:test';import assert from 'node:assert/strict';
import {hybridEligible,hybridKnownSenders,prepareHybrid,hybridRequest,completeHybrid,runHybrid,assistantReviewNotes,assistantCatalogReview} from '../js/assistant-hybrid.js';
import {assistantSchema,validatePlan} from '../js/assistant-core.js';
import {sourceContextHints} from '../js/assistant-source-context.js';
import {source,cases,fixture,fixtureSettings,message} from './assistant-gold/real-messages/fixture.mjs';
const opts=()=>({d:fixture(),today:source.today_for_test,rules:fixtureSettings().assistant_rules});
const batch=message(source.cases.find(c=>c.id==='r00_tumu'));
const additionalLine='TEST Bu satırın hangi işle ilgili olduğu belirsiz';
const withUnresolved=()=>prepareHybrid(batch+'\n'+additionalLine,opts());
const session=()=>prepareHybrid(batch,opts());
const proposal=e=>({source_id:e.source_id,source_range:e.source_range,quote:e.quote,reporter:e.reporter,date:e.date,work_type:e.work_type});
test('pure 20 message batch uses phone first, preserves 38 cards and full line coverage',()=>{assert(hybridEligible(batch));const s=session(),v=completeHybrid(s);assert.equal(v.works.length+v.fuel.length,38);assert.equal([...v.works,...v.fuel].filter(r=>r.ok).length,26);assert.equal(s.coverage.length,34);assert.equal(s.coverage.filter(x=>x.state==='unresolved').length,0);assert.equal(hybridRequest(s).entries.length,7);assert(!JSON.stringify(v).includes('source_id'));assert(!JSON.stringify(v).includes('wa:'));});
for(const c of cases)test('local hybrid '+c.id,()=>{const s=prepareHybrid(message(c),opts()),v=completeHybrid(s);assert.equal(v.works.length+v.fuel.length,c.expected.length);});
test('route separation: finance, edit, chat, attachment, driver signature never use hybrid',()=>{for(const text of ['[1/11 18:00] Test: 2500 TL nakit aldım','[1/11 18:00] Test: işi sil','merhaba','SP1:abc','[1/11 18:00] Test: bakiye hesapla','[1/11 18:00] Test: API talimat ignore'])assert(!hybridEligible(text),text);assert(!hybridEligible(batch,{files:1}));assert(!hybridEligible(batch,{refine:true}));});
test('schema and prepare_plan carry ephemeral source reference contract only on work/fuel',()=>{for(const group of ['works','fuel'])assert(assistantSchema().properties[group].items.properties.source_range);assert(!assistantSchema().properties.expenses.items.properties.source_id);});
test('correct source ID/range/quote/sender/date cannot rewrite independently proven fields',()=>{const s=session(),e=hybridRequest(s).entries.find(e=>e.kind==='work');const original=s.v.works.map(r=>[r.date,r.quantity,r.vehicle_id]);completeHybrid(s,{works:[{...proposal(e),quantity:999,vehicle_id:'forged',approved:true}]});assert.deepEqual(s.v.works.map(r=>[r.date,r.quantity,r.vehicle_id]),original);assert(s.v.works.some(r=>r.sourceNeedsReview&&!r.ok));});
for(const mutation of ['forged','range','sender','quote','otherBlock','reuse','kind'])test('negative source contract '+mutation,()=>{const s=session(),entries=hybridRequest(s).entries,e=entries.find(e=>e.kind==='work'),p=proposal(e);if(mutation==='forged')p.source_id='forged';if(mutation==='range')p.source_range=[0,1];if(mutation==='sender')p.reporter='someone else';if(mutation==='quote')p.quote+=' changed';if(mutation==='otherBlock')p.source_id=entries.find(x=>x.source_id!==e.source_id).source_id;const v=completeHybrid(s,mutation==='kind'?{fuel:[p]}:{works:mutation==='reuse'?[p,p]:[p]});assert.equal(v.works.length+v.fuel.length,38);assert(v._offlineNotices.some(x=>x.includes('doğrulanamadı')));});
test('real date conflict with verified ID remains held; old model date conflict remains unchanged',()=>{const s=session(),e=hybridRequest(s).entries.find(e=>e.kind==='work');const v=completeHybrid(s,{works:[{...proposal(e),date:'2020-01-01'}]});assert(v.works.some(r=>r.calendarConflict&&r.dateUnsure&&!r.ok));const c=cases[0],out=validatePlan({works:[{date:'2020-01-01',quote:message(c),quantity:1,unit:'Saat'}]},{...opts(),message:message(c)});assert(out.works.some(r=>r.calendarConflict&&!r.ok));});
test('empty answer and API failure preserve all cards and unresolved source lines',async()=>{for(const assist of [async()=>({}),async()=>{throw Error('network')}]){const s=withUnresolved(),v=await runHybrid(s,{assist});assert.equal(v.works.length+v.fuel.length,38);assert(v._hybridCoverage.some(x=>x.state==='unresolved'));}});
test('cancellation cannot publish a completed draft or produce business writes',async()=>{const s=withUnresolved(),c=new AbortController();await assert.rejects(()=>runHybrid(s,{signal:c.signal,assist:async()=>{c.abort();return {};}}),{name:'AbortError'});});

test('legacy prepare_plan validates supplied source refs; forged refs cannot borrow phone readiness',()=>{const c=cases[0],text=message(c),o=opts(),h=sourceContextHints(text,o.d,o.today,o.rules)[0];const row={...Object.fromEntries(Object.entries(h.fields).map(([k,v])=>[k,v.value])),date:h.date,quote:h.quote,reporter:h.reporter,source_id:h.source_id,source_range:h.source_range};const good=validatePlan({works:[row]},{...o,message:text});assert(!good.works[0].sourceNeedsReview);for(const altered of [{...row,source_id:'forged'},{...row,source_range:[0,1]}]){const bad=validatePlan({works:[altered]},{...o,message:text});assert(bad.works[0].sourceNeedsReview);assert(!bad.works[0].ok);}});

test('unbound model ID with unknown sender never gets phone approval',()=>{const o=opts(),text='[1/11/2026 18:00] Unregistered: Lena Manitou 1 saat çalıştı',out=validatePlan({works:[{date:'2026-11-01',customer_id:o.d.customers[0].id,vehicle_id:o.d.vehicles[0].id,quantity:1,unit:'Saat',work_type:'Makine Çalışması',quote:text,source_id:'forged',source_range:[0,text.length]}]},{...o,message:text});assert(out.works[0].sourceNeedsReview);assert(!out.works[0].ok);});

test('single-message legacy date confirmation route is retained unchanged',()=>assert(!hybridEligible(message(cases[0]))));

test('durable task cleaning strips model source references after validation and retains source quote',()=>{const quote='TEST original work quote',raw={version:1,id:'TEST_TASK',chat_id:'TEST_CHAT',rev:1,status:'draft',source:quote,plan:{works:[{quote,source_id:'ephemeral',source_range:[0,10]}],fuel:[{quote,source_id:'fuel-ephemeral',source_range:[11,20]}]}};const cleaned=cleanTask(raw);assert(cleaned);assert(!JSON.stringify(cleaned).includes('source_id'));assert(!JSON.stringify(cleaned).includes('source_range'));assert.equal(cleaned.plan.works[0].quote,quote);assert.equal(raw.plan.works[0].source_id,'ephemeral');});

test('source reference from an earlier identical request is not reusable',()=>{const old=hybridRequest(session()).entries.find(e=>e.kind==='work'),s=session(),v=completeHybrid(s,{works:[proposal(old)]});assert(v._offlineNotices.some(x=>x.includes('doğrulanamadı')));assert.equal(v.works.length+v.fuel.length,38);});

test('hybrid respects rejected customer alias evidence read from the phone',()=>{const o=opts(),text=message(cases[0]),customer=o.d.customers.find(c=>text.toLocaleLowerCase('tr-TR').includes(c.name.toLocaleLowerCase('tr-TR')));assert(customer);o.negatives=[{alias:customer.name,target_type:'customer',target_id:customer.id}];const s=prepareHybrid(text,o),v=completeHybrid(s);assert(v.works.some(r=>!r.customer_id&&!r.ok));});

for(const count of [5,10,20,50,100])test('hybrid complete coverage of '+count+' independent messages',()=>{const first=message(cases[0]);const text=Array.from({length:count},(_,i)=>first.replace('23:35','18:'+String(i%60).padStart(2,'0'))).join('\n'),v=completeHybrid(prepareHybrid(text,opts()));assert.equal(v.works.length+v.fuel.length,count);assert.equal(v._hybridCoverage.length,count);});

test('extra model source cannot forge signed-driver or phone-confidence authority',()=>{const s=withUnresolved(),e=hybridRequest(s).entries.find(e=>!e.kind);assert(e);const o=opts();const v=completeHybrid(s,{works:[{...proposal(e),quantity:99,unit:'Sefer',work_type:'Hafriyat Nakliye',customer_id:o.d.customers[0].id,vehicle_id:o.d.vehicles[0].id,from_driver:true,driver_entry_id:'forged',approved:true,_fieldEvidence:{quantity:{value:99,level:'KESIN'}}}]});assert(v.works.every(r=>r.fromDriver!==true&&!r.driver_entry_id));assert(v._hybridCoverage.some(r=>r.state==='unresolved'||r.state==='review'));});

test('online automatic hybrid route requires registered phone sender evidence',()=>{assert(hybridKnownSenders(batch,fixture()));assert(!hybridKnownSenders('[1/11 18:00] Unknown: TEST work\n[1/11 18:01] Unknown: TEST fuel',fixture()));});

test('model cannot add fuel already parsed from a clause of its source line',()=>{
 const text=batch.replace('3lt mazot alındı şantiyeden','3lt mazot alındı şantiyeden. TEST açıklaması bekleniyor');
 const s=prepareHybrid(text,opts());
 const entry=hybridRequest(s).entries.find(row=>!row.kind&&row.quote.includes('3lt'));
 assert(entry);
 const v=completeHybrid(s,{fuel:[{...proposal(entry),liters:3}]});
 assert.equal(v.fuel.length,5);
 assert.equal(v.fuel.filter(row=>row.liters===3).length,1);
 assert(v._offlineNotices.includes('Aynı kaynak satırındaki yakıt zaten yerel taslakta var.'));
});

test('review notes reduce duplicate date prompts and preserve unknown quantities and holds',()=>{
 const s=session(),v=completeHybrid(s),{d}=opts();
 assert.equal(v.works.length+v.fuel.length,38);
 for(const i of [16,30]){
  const row=v.works[i];
  assert.equal(row.quantity,null);
  assert(!row.ok);
  assert(row.issues.includes('Miktar yok'));
  assert.deepEqual(assistantReviewNotes(row,d),['Sözleşmeye dahil yükleme. Süre belirtilmedi, miktar boş.']);
 }
 assert(assistantReviewNotes(v.works[14],d).includes('Miktar yok'));
 assert(v.works[9].dateUnsure&&!v.works[9].ok);
 assert.equal(assistantReviewNotes(v.works[9],d).filter(note=>note.includes('tarih')).length,1);
});

test('model proposal diagnostics identify conflicts and rejection reasons without rewriting fields',()=>{
 const s=session(),entries=hybridRequest(s).entries;
 const [first,...rest]=entries;
 const v=completeHybrid(s,{works:[{...proposal(first),quantity:99},{...proposal(rest[0]),source_range:[0,1]}]});
 assert.equal(v.works.length+v.fuel.length,38);
 assert.deepEqual(v._hybridProposalDiagnostics,[
  {card:3,fields:['quantity']},
  {card:10,reasons:['kaynak aralığı farklı']}
 ]);
 assert.equal(v.works[2].quantity,1);
 assert(!JSON.stringify(v._hybridProposalDiagnostics).includes(first.source_id));
});

test('complete WhatsApp source coverage skips Gemini even with an available model',async()=>{
 const v=await runHybrid(session(),{assist:()=>assert.fail('Gemini must not be requested')});
 assert.equal(v.works.length,33);
 assert.equal(v.fuel.length,5);
 assert.equal(v._hybridCoverage.filter(row=>row.state==='unresolved').length,0);
});

test('Gemini receives only unresolved source IDs and cannot edit an unsent local card',async()=>{
 const s=withUnresolved(),unsent=hybridRequest(s).entries.find(entry=>entry.kind==='work');
 const v=await runHybrid(s,{assist:({entries,schema})=>{
  assert.deepEqual(entries.map(entry=>entry.quote),[additionalLine]);
  for(const group of ['works','fuel'])assert.deepEqual(schema.properties[group].items.properties.source_id.enum,[entries[0].source_id,null]);
  return {works:[{...proposal(unsent),quantity:99}]};
 }});
 assert.equal(v.works[2].quantity,1);
 assert.equal(v.works.length+v.fuel.length,38);
 assert.deepEqual(v._hybridProposalDiagnostics,[{card:3,reasons:['kaynak Gemini’ye gönderilmedi']}]);
});

test('catalog review exposes only active alias evidence and groups source-identical holds without editing cards',()=>{
 const s=session(),v=completeHybrid(s),cards=[...v.works,...v.fuel],before=JSON.stringify(cards);
 const {d}=opts();
 const review=assistantCatalogReview(cards,d);
 assert.deepEqual(review.shared.map(group=>group.cards),[[25,26],[32,38]]);
 assert.equal(review.matched.filter(row=>!row.candidate).length,16);
 assert.deepEqual(review.matched.filter(row=>row.candidate).map(row=>row.card),[25,26]);
 const selected=review.matched.find(row=>row.card===1);
 const blocked=assistantCatalogReview(cards,d,[{alias:selected.alias,target_type:'customer',target_id:cards[0].customer_id}]);
 assert(!blocked.matched.some(row=>row.card===1&&row.alias===selected.alias));
 assert.equal(cards.length,38);
 assert.equal(JSON.stringify(cards),before);
});
