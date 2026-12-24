import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,writeFile} from 'node:fs/promises';
import {buildDocument} from '../js/document-engine.js';
import {hakedisSpec} from '../js/pdf.js';
import {calcHakedisTotals} from '../js/core.js';
const oldFetch=globalThis.fetch;
globalThis.fetch=async url=>{
 if(url instanceof URL && url.protocol==='file:' && /\/vendor\/DejaVuSans(-Bold)?\.ttf$/.test(url.pathname))return new Response(await readFile(url));
 throw new Error('External network disabled in PDF test');
};
const date='2026-12-24';
const item={work_record_id:'TEST1',customer_id:'TESTC',date,vehicle_id:'TESTV',vehicle_name:'TEST Araç',work_type:'Makine Çalışması',quantity:6,unit:'Saat',unit_price:4500,kdv_rate:20,kdv_included:false};
const totals=calcHakedisTotals([item]);
const h={customer_id:'TESTC',hakedis_no:1,date_from:date,date_to:date,status:'Kesinleşti',items:totals.lines,subtotal:totals.subtotal,kdv_total:totals.kdv,grand_total:totals.grand};
const names={customers:{TESTC:'TEST Çığ Şantiye'},vehicles:{TESTV:'TEST Araç'},sites:{}};
const data={work_records:[{...item,id:'TEST1'}],documents:[],slips:[]};
const spec=()=>hakedisSpec(h,names,{data,account:{collected:20000,balance:12400}});
const count=bytes=>[...Buffer.from(bytes).toString('latin1').matchAll(/\/Type \/Page\b/g)].length;
test('simple priced claim is a single page with signature labels and all financial cells',async()=>{
 const original=structuredClone(h), pdf=await buildDocument(spec()),buf=await pdf.arrayBuffer();
 if(process.env.PDF_TEST_OUTPUT)await writeFile(process.env.PDF_TEST_OUTPUT,new Uint8Array(buf));
 assert.equal(count(buf),1);assert.ok(pdf.size<1000000);assert.deepEqual(h,original);
 const raw=Buffer.from(buf).toString('latin1');
 const strings=[...raw.matchAll(/<([0-9a-f]+)> Tj/g)].map(m=>m[1].match(/.{4}/g).map(v=>String.fromCharCode(parseInt(v,16))).join('')).join(' ');
 for(const expected of ['TEST Çığ Şantiye','27.000,00 TL','5.400,00 TL','32.400,00 TL','İşveren Kontrolü','Yüklenici','Müşteri güncel cari bakiyesi'])assert.ok(strings.includes(expected),expected);

});
test('long claim paginates rather than cutting or suppressing rows',async()=>{
 const items=Array.from({length:50},(_,i)=>({...item,work_record_id:'TEST'+i,vehicle_name:'TEST Araç '+i,site_name:'TEST site '+i}));
 const t=calcHakedisTotals(items),claim={...h,items:t.lines,subtotal:t.subtotal,kdv_total:t.kdv,grand_total:t.grand};
 const blob=await buildDocument(hakedisSpec(claim,names,{account:{collected:0,balance:t.grand}}));
 assert.ok(count(await blob.arrayBuffer())>1);
});
test.after(()=>{globalThis.fetch=oldFetch});
