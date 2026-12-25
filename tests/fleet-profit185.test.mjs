import test from 'node:test';
import assert from 'node:assert/strict';
import {vehicleKpis} from '../js/expert-core.js';

const date='2026-12-04', range={from:'2026-12-01',to:date};
const row={date,vehicle_id:'v'}, job={...row,id:'j',unit:'Saat',quantity:4,price_snapshot:{amount:12000,kdv_included:true,kdv_rate:20}};
const data=()=>({vehicles:[{id:'v',name:'TEST Makine'}],work_records:[structuredClone(job)],fuel_records:[{...row,id:'f',liters:30,total:1500}]});
const kpi=d=>vehicleKpis(d,range)[0];
test('Fiyatı eksik iş bulunan araçta sonuç hesaplanmaz',()=>{
  const d=data();d.work_records.push({...job,id:'missing',price_snapshot:null});
  assert.equal(kpi(d).kar_TL,null);
});
test('KDV dahil iş, bağlantılı alış, ödeme ve ek bedel ayrı ayrı iş sayılmaz',()=>{
  const d=data();
  d.work_records.push({...job,id:'b',billing_only:true,physical_work_id:'j',price_snapshot:{amount:2000,kdv_included:false}});
  d.payables=[{...row,id:'p',source_store:'fuel_records',source_id:'f',items:[{gross:1800,net:1500,tax:300}]}];
  d.supplier_payments=[{...row,id:'p2',amount:1800}];
  d.cash_records=[{...row,id:'cash',amount:9000}];
  const v=kpi(d);
  assert.equal(v.is,1);assert.equal(v.birimler.Saat,4);assert.equal(v.gelir_TL,12000);
  assert.equal(v.yakit_TL,1500);assert.equal(v.kar_TL,10500);
});
test('Bakım masrafı olan çalışmamış araç da listede kalır',()=>{
  const d=data();d.work_records=[];d.fuel_records=[];
  d.maintenance_records=[{...row,id:'m',cost:7200}];
  assert.equal(kpi(d)?.bakim_TL,7200);
});

import {fleetProfit,profitPeriod} from '../js/fleet-profit-core.js';
import {freeWorkSnapshot} from '../js/free-work-core.js';
const model=d=>fleetProfit(d,range);
const one=d=>model(d).rows[0];
test('Net hakediş iş bedelinin yerini alır, mükerrer kesin kaynak sonuç vermez',()=>{
  const d=data(),w=d.work_records[0];
  const item={work_record_id:w.id,quantity:4,unit:'Saat',unit_price:3000,kdv_rate:20,kdv_included:true,amount:10000,kdv:2000,total:12000};
  w.customer_id='c';w.price_snapshot={...item,locked:true};
  d.hakedis=[{id:'h',items:[item],status:'Kesinleşti',date_from:date,date_to:date,customer_id:'c',subtotal:10000,kdv_total:2000,grand_total:12000}];
  assert.equal(one(d).result,8500);
  d.hakedis.push({...d.hakedis[0],id:'h2'});
  assert.equal(one(d).result,null);
});
test('Yalnız açık bedelsiz iş sıfır sayılır. Litre hakkı TL yapılmaz',()=>{
  const d=data(),w=d.work_records[0];
  w.no_charge=true;w.price_snapshot=freeWorkSnapshot();
  assert.equal(one(d).result,-1500);
  w.no_charge=false;w.price_snapshot=null;w.customer_fuel_allowance_l=75;
  d.fuel_records.push({...row,id:'t',fuel_source:'Müşteri Verdi',liters:20});
  const r=one(d);
  assert.deepEqual([r.earned,r.received,r.liters,r.cost,r.result],[75,20,50,1500,null]);
});
test('Karma birim toplanmaz. Gelecek, iptal, silinmiş ve devir hariç. Veri değişmez',()=>{
  const d=data();
  d.work_records.push({...job,id:'k',unit:'Sefer'},{...job,id:'l',date:'2026-12-05'},{...job,id:'m',deleted_at:date});
  d.maintenance_records=[{...row,id:'ma',status:'İptal',cost:8000}];
  d.payables=[{...row,id:'p',bill_kind:'Açılış / Devir',gross_total:4800}];
  const before=structuredClone(d),r=one(d);
  assert.deepEqual([r.count,r.days,r.perUnit,r.litersPerUnit,r.result,r.last],[2,1,null,null,18500,date]);
  assert.deepEqual(d,before);
});
test('Ortak masraf dağıtımı tek sayılır. Depo, tahsilat ve döküm yüklemesi maliyet değildir',()=>{
  const d=data();
  d.vehicles.push({id:'v2',name:'TEST 2'});
  d.expense_records=[{id:'e',date,amount:100},{...row,id:'dep',amount:900,dump_deposit:true}];
  d.cost_allocations=[{id:'ca',status:'Aktif',source_store:'expense_records',source_id:'e',
    targets:[{vehicle_id:'v',gross:66.67},{vehicle_id:'v2',gross:33.33}]}];
  d.payables=[{...row,id:'p',source_store:'fuel_tank_movements',gross_total:4800}];
  d.cash_records=[{...row,amount:9000}];
  const m=model(d);
  assert.deepEqual([m.cost,m.result,m.rows[0].cost,m.rows[1].cost],[1600,8400,1566.67,33.33]);
});
test('Eksik yakıt, bakım, oran, taşeron maliyeti ve maliyetsiz araçta katkı kapalı',()=>{
  for(const change of [d=>d.fuel_records[0].total=null,d=>d.maintenance_records=[{...row,id:'m',cost:null}],
    d=>d.work_records[0].price_snapshot.kdv_rate=null,d=>d.work_records[0].contractor_id='x',d=>d.fuel_records=[]]){
    const d=data();change(d);const m=model(d);
    assert.equal(m.result,null);assert.equal(m.review,1);assert.equal(m.rows[0].perUnit,null);
  }
});
test('Kaynak aracına bağlı fatura tek maliyet. Farklı araçta insan kontrolü',()=>{
  const d=data();d.payables=[{id:'p',date,source_store:'fuel_records',source_id:'f',items:[{gross:1400}]}];
  assert.equal(one(d).parts.fuel,1400);
  d.payables[0].vehicle_id='other';assert.equal(one(d).result,null);
});
test('Yerel dönemler ve geçersiz aralık',()=>{
  assert.deepEqual(profitPeriod('last','2027-01-01'),{from:'2026-12-01',to:'2026-12-31'});
  assert.deepEqual(profitPeriod('rolling','2028-03-01'),{from:'2028-02-01',to:'2028-03-01'});
  assert.throws(()=>fleetProfit(data(),{from:date,to:'2026-11-31'}));
  assert.throws(()=>fleetProfit(data(),{from:date,to:'2026-11-30'}));
});
