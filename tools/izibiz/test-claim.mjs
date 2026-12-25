import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sample,prepare} from '../../js/izibiz-test.js';
for (const kind of ['EF','EA']) test(kind+' kuruş ve gizlilik',()=>{
 const d=sample(kind);
 d.work_records[0].note='MAZOT LEDA';
 const before=structuredClone(d);
 const out=prepare(d,'test-'+kind);
 assert.equal(out.total,2940000);
 assert.equal(out.lines.length,2);
 assert.doesNotMatch(JSON.stringify(out),/MAZOT|LEDA|customer|price_snapshot/);
 assert.deepEqual(d,before);
});
for (const [name,change] of Object.entries({
 Taslak:(h)=>h.status='Taslak',
 Silindi:h=>h.deleted_at='2026-12-25',
 Kapali:h=>h.active=false,
 CariEksik:(h,w,d)=>d.cari_movements=[],
 CariCift:(h,w,d)=>d.cari_movements.push(d.cari_movements[0]),
 CariYanlis:(h,w,d)=>d.cari_movements[0].amount++,
 Duzeltme:(h,w,d)=>d.cari_movements.push({type:'Duzeltme',ref_id:h.id,claim_correction:{}}),
 Faturali:(h,w)=>w.invoice_no='TEST',
 Tekrar:h=>h.items.push(h.items[0]),
 Tevkifat:h=>h.tevkifat='2/10',
 Miktar:(h,w)=>w.quantity++,
 Kdv:h=>h.items[0].kdv++,
 Toplam:h=>h.grand_total++,
 Musteri:(h,w)=>w.customer_id='x',
 Fiyat:(h,w)=>w.price_snapshot.unit_price++,
 Kilit:(h,w)=>w.price_snapshot.locked=false,
 Iceride:(h,w,d)=>d.customers[0].internal=true,
 Yakit:(h,w)=>{h.items[0].work_type=w.work_type='Yakıt'}
}))test(name,()=>{
 const d=sample('EF');change(d.hakedis[0],d.work_records[0],d);
 assert.throws(()=>prepare(d,'test-EF'));
});
test('Üç seferlik ayrı hakediş',()=>{
 assert.equal(prepare(sample('EF3'),'test-EF3').total,4140000);
});
