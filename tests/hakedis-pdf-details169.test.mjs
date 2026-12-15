import assert from 'node:assert/strict';
import {test} from 'node:test';
import {hakedisPdfDetails} from '../js/hakedis-pdf-details.js';
import {hakedisSpec} from '../js/pdf.js';
import {calcHakedisTotals} from '../js/core.js';
import {prepareUnpricedReconciliation,unpricedReconciliationSpec} from '../js/unpriced-reconciliation.js';
const date='2026-12-14',names={customers:{C:'TEST müşteri'},sites:{S:'TEST şantiye'},vehicles:{V:'TEST kamyon'}};
const row=(id,extra={})=>({work_record_id:id,customer_id:'C',date,site_id:'S',vehicle_id:'V',work_type:'Mıcır Nakliye',material:'Mıcır',quantity:1,unit:'Sefer',unit_price:5000,kdv_rate:20,kdv_included:false,...extra});
const claim=items=>{const t=calcHakedisTotals(items);return {customer_id:'C',site_id:'S',date_from:date,date_to:date,status:'Taslak',hakedis_no:1,items:t.lines,subtotal:t.subtotal,kdv_total:t.kdv,grand_total:t.grand};};
const data=items=>({customers:[{id:'C',name:'TEST müşteri'}],sites:[{id:'S',customer_id:'C',name:'TEST şantiye'}],work_records:items.map(i=>({...i,id:i.work_record_id})),documents:[],slips:[]});
test('physical units, verified and approximate tonnes separate; repeated physical source and extra customer fee never inflate totals',()=>{
 const h=claim([row('a',{quantity:2,tonnage:50,tonnage_scope:'total'}),row('b',{tonnage:26,tonnage_scope:'total',tonnage_estimated:true}),row('c',{quantity:2,tonnage:50}),row('d',{unit:'Saat',quantity:9,work_type:'Makine Çalışması',material:''}),row('e',{unit:'Yevmiye',quantity:14,work_type:'Makine Çalışması',material:''}),row('fee',{billing_only:true,quantity:2,tonnage:50,tonnage_scope:'total'}),row('a',{quantity:2,tonnage:50,tonnage_scope:'total'})]);
 const m=hakedisPdfDetails(h,names);assert.deepEqual(m.units,{Sefer:5,Saat:9,Yevmiye:14});assert.equal(m.knownTon,50);assert.equal(m.estimatedTon,26);assert.equal(m.uncertainTon,1);assert.match(JSON.stringify(m.sections),/bir kez sayıldı/);assert.match(JSON.stringify(m.sections),/tahmini|Tahmini/);
});
test('current source enrichment is exact, customer-scoped, read only; raw messages/internal costs and other clients never leak',()=>{
 const h=claim([row('a')]),d=data(h.items);Object.assign(d.work_records[0],{tonnage:26.7,slip_no:'TEST-001',quarry:'TEST ocak',dump_area:'TEST varış',customer_note:'TEST kısa açıklama',description:'SECRET other client whole WhatsApp',raw_message:'SECRET raw',internal_note:'SECRET cost',dump_cost:987654});
 d.documents=[{id:'doc',category:'Döküm Fişi',owner_type:'work',owner_id:'a',customer_id:'C',date,doc_no:'TEST-002'},{id:'foreign',category:'Döküm Fişi',owner_type:'work',owner_id:'a',customer_id:'OTHER',date,doc_no:'SECRET ticket'}];
 const before=JSON.stringify({h,d}),m=hakedisPdfDetails(h,names,d);assert.equal(m.knownTon,26.7);assert.match(JSON.stringify(m),/TEST-001.*TEST-002/);assert.match(JSON.stringify(m),/TEST ocak → TEST varış/);assert.match(JSON.stringify(m),/TEST kısa açıklama/);assert.doesNotMatch(JSON.stringify(m),/SECRET|987654/);assert.equal(JSON.stringify({h,d}),before);
 for(const patch of [{customer_id:'OTHER'},{date:'2026-12-13'},{quantity:2},{vehicle_id:'other'}]){const next=structuredClone(d);Object.assign(next.work_records[0],patch);const m=hakedisPdfDetails(h,names,next);assert.equal(m.knownTon,0);assert.doesNotMatch(JSON.stringify(m),/TEST-001|TEST-002|TEST ocak/);}
});
test('stored claim net/VAT/grand totals and financial grouping remain byte-equivalent; details preserve each work separately',()=>{
 const h=claim([row('a'),row('b',{vehicle_name:'OTHER'})]),before=structuredClone(h),spec=hakedisSpec(h,names);
 assert.equal(spec.sections[1].rows.length,1);assert.equal(spec.sections[1].rows[0].at(-1),'10.000,00 TL');
 assert.equal(spec.sections.find(s=>s.title==='Fiş, Güzergâh ve Çalışma Ayrıntıları').rows.length,2);
 assert.deepEqual(spec.sections.find(s=>s.layout==='totals').pairs,[['Ara toplam','10.000,00 TL'],['KDV','2.000,00 TL'],['Genel toplam','12.000,00 TL']]);assert.deepEqual(h,before);assert.deepEqual(spec.signatures,['İşveren Kontrolü','Yüklenici']);
});
test('missing/invalid values never become guessed quantity, price or zero tons; explicit zero price remains valid',()=>{
 for(const value of [null,undefined,'',NaN,Infinity,true,{},-1]){const h=claim([row('a')]);h.items[0].quantity=value;const m=hakedisPdfDetails(h,names);assert.equal(m.units.Sefer,undefined);assert.match(JSON.stringify(m.sections),/Geçersiz veya eksik miktar/);}
 const h=claim([row('a')]);h.items[0].unit_price=null;const s=hakedisSpec(h,names);assert.equal(s.sections[1].rows[0].at(-2),'Fiyat belirtilmemiş');assert.match(s.sections.find(x=>x.layout==='totals').title,/incelemesi/);assert.equal(s.sections.find(x=>x.layout==='totals').pairs[0][1],'5.000,00 TL');
 const zero=claim([row('a',{unit_price:0})]);assert.equal(hakedisPdfDetails(zero,names).missingPrices,0);
});
test('included VAT and crane stored amounts are preserved without tariff recalculation',()=>{
 const h=claim([row('vat',{unit_price:6000,kdv_included:true}),row('crane',{unit:'Saat',quantity:2,work_type:'Vinç Çalışması',formula:'CRANE_FIRST_HOUR',first_hour_price:9000,next_hour_price:3000})]);const original=JSON.stringify(h),s=hakedisSpec(h,names);
 assert.equal(s.sections[1].rows[0].at(-1),'5.000,00 TL');assert.equal(s.sections[2].rows[0].at(-1),'12.000,00 TL');assert.equal(JSON.stringify(h),original);
});
test('unpriced PDF shares quantity/ton scope but exposes no prices, raw notes, costs or financial totals; metadata changes invalidate export key',()=>{
 const h=claim([row('a')]),d=data(h.items);Object.assign(d.work_records[0],{tonnage:25,customer_note:'TEST approved note',description:'SECRET raw note'});
 const p=prepareUnpricedReconciliation(d,h,h.items),s=unpricedReconciliationSpec(p.h,p.names,{details:p.details});assert.match(JSON.stringify(s),/25 ton/);assert.doesNotMatch(JSON.stringify(s),/SECRET|5\.000|6\.000|unit_price|kdv_rate|grand_total|price_snapshot/);assert.match(JSON.stringify(s),/parasal toplam hesaplanmadı/);
 d.work_records[0].tonnage=26;assert.notEqual(prepareUnpricedReconciliation(d,h,h.items).key,p.key);
});

test('missing legacy header totals never render as zero or get recomputed',()=>{const h=claim([row('x')]);h.grand_total=null;const before=JSON.stringify(h),s=hakedisSpec(h,names);assert.equal(s.sections.find(x=>x.layout==='totals').pairs.at(-1)[1],'Belirtilmemiş');assert.equal(JSON.stringify(h),before);});

test('unpriced reconciliation has its own document identity and no financial header explanations',()=>{const h=claim([row('a')]),d=data(h.items),p=prepareUnpricedReconciliation(d,h,h.items),s=unpricedReconciliationSpec(p.h,p.names,{details:p.details});assert.equal(s.template,'reconciliation');assert.doesNotMatch(JSON.stringify(s),/net tutar|KDV ve genel toplam|price_snapshot|unit_price/);});
