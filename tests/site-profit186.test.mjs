import test from 'node:test';
import assert from 'node:assert/strict';
import {siteProfit} from '../js/site-profit-core.js';
import {operatingResult} from '../js/enterprise-core.js';
import {freeWorkSnapshot} from '../js/free-work-core.js';

const date='2026-12-04',range={from:'2026-12-01',to:date,today:date};
const r={customer_id:'c',site_id:'s',date,vehicle_id:'v'};
const data=()=>({
  customers:[{id:'c',name:'TEST müşteri'},{id:'d',name:'TEST diğer',parent_customer_id:'c'}],
  sites:[{id:'s',customer_id:'c',name:'TEST 1'},{id:'s2',customer_id:'c',name:'TEST 2'},{id:'s3',customer_id:'d',name:'TEST 3'}],
  personnel:[{id:'p',name:'TEST kişi',daily_wage:6000}],vehicles:[{id:'v',name:'TEST kamyon'}],
  work_records:[{id:'w',...r,work_type:'Nakliye',personnel_id:'p',unit:'Sefer',quantity:10,price_snapshot:{amount:54000,kdv_rate:20,kdv_included:true}}],
  fuel_records:[{id:'f',date,vehicle_id:'v',liters:500,total:32500}],
});
const run=(d,more={})=>siteProfit(d,{...range,...more});
const first=d=>run(d).sites[0];
test('Net iş değeri, kayıtlı ve tahmini maliyet, hedef oran, kuruş ve salt okuma',()=>{
  const d=data(),before=structuredClone(d),m=first(d);
  assert.deepEqual([m.income,m.estimated,m.actual,m.result,m.price.current,m.price.target],[45000,38500,0,6500,4500,5133.34]);
  assert.equal(m.state,'low');assert.equal(run(d,{margin:30}).sites[0].price.target,5500);
  assert.equal(run(d,{margin:10}).clients[0].state,'good');
  assert.deepEqual(d,before);
});
test('Bir müşteri, iki şantiye. Personel günü ve yakıt havuzu sadece bir kez paylaşılır',()=>{
  const d=data();
  d.work_records.push({...d.work_records[0],id:'w2',site_id:'s2',quantity:5});
  d.fuel_records[0].total=100.01;
  const {sites,clients}=run(d);
  assert.deepEqual(sites.map(x=>x.estimated),[3066.67,3033.34]);
  assert.equal(clients[0].cost,6100.01);assert.equal(clients[0].result,83899.99);assert.equal(clients[0].price,null);
});
test('Aynı araçta karışık birim ve eksik yakıt için fiyat üretilemez',()=>{
  const d=data();d.work_records.push({...d.work_records[0],id:'x',unit:'Saat'});
  assert.equal(first(d).result,null);
  d.fuel_records[0].site_id='s';
  assert.equal(first(d).result,51500);assert.equal(first(d).price,null);
  d.fuel_records[0].total=null;assert.equal(first(d).result,null);
});
test('Ödeme ve tahsilat yalnız alacağı değiştirir. Vade müşteri düzeyinde kalır',()=>{
  const d=data();d.cari_movements=[{id:'c1',date,customer_id:'c',type:'Tahsilat',amount:-2000}];
  d.cash_records=[{...r,id:'cash',amount:2000}];d.supplier_payments=[{...r,id:'sp',amount:900}];
  const {sites,clients}=run(d,{notes:{c:{promise_date:'2026-12-03',promise_amount:5000}}});
  assert.equal(clients[0].balance,43000);assert.equal(clients[0].due,5000);
  assert.equal(sites[0].result,6500);assert.ok(!('due' in sites[0]));
});
test('İptal, silme, gelecek, depo alışı, döküm yüklemesi ve genel gider hariç',()=>{
  const d=data();
  d.expense_records=[{...r,id:'e',amount:500,dump_deposit:true},{...r,id:'e2',amount:10,deleted_at:date},{...r,id:'e3',amount:100,status:'İptal'},{...r,id:'e4',date:'2027-01-01',amount:400},{date,id:'e5',amount:1500}];
  d.payables=[{...r,id:'p1',gross_total:500,source_store:'fuel_tank_movements'}];
  const m=run(d);assert.equal(m.sites[0].cost,38500);assert.equal(m.excluded.costs,1);
});
test('Alışa bağlı gider, araçla gelen fatura ve aktif paylar bir kez alınır',()=>{
  const d=data();d.expense_records=[{...r,id:'e',amount:1500},{date,id:'shared',amount:100}];
  d.payables=[{id:'p1',date,source_store:'expense_records',source_id:'e',items:[{gross:1200,net:1000,tax:200}]},
    {id:'p2',date,source_store:'fuel_records',source_id:'f',items:[{gross:30000,net:25000,tax:5000}]}];
  d.cost_allocations=[{id:'a',source_store:'expense_records',source_id:'shared',status:'Aktif',targets:[{site_id:'s',gross:80},{site_id:'s2',gross:20}]}];
  const m=run(d);assert.equal(m.sites[0].cost,32080);assert.equal(m.clients[0].cost,32100);
  assert.equal(m.sites[1].result,null);assert.equal(m.clients[0].result,null);
});
test('Kesinleşen hakediş bedeli ikinci gelir olmaz, kaynak çelişkisi bloke edilir',()=>{
  const d=data(),w=d.work_records[0];
  const item={work_record_id:w.id,quantity:10,unit:w.unit,unit_price:5400,kdv_rate:20,kdv_included:true,amount:45000,kdv:9000,total:54000};
  w.price_snapshot={...item,locked:true};
  d.hakedis=[{id:'h',items:[item],status:'Kesinleşti',date_from:date,date_to:date,customer_id:'c',subtotal:45000,kdv_total:9000,grand_total:54000}];
  assert.equal(first(d).result,6500);
  d.hakedis[0].customer_id='d';assert.equal(first(d).result,null);
});
test('Götürü işte doğrulanmış sözleşme bedeli, ödeme kaydından bağımsız tek gelir',()=>{
  const d=data();d.work_records[0].price_snapshot={amount:0,price_source:'Sözleşmeye dahil'};
  d.sites[0].deal={basis:'Götürü',charge:{cari_id:'m',net:50000,kdv:10000,gross:60000}};
  d.cari_movements=[{id:'m',date,customer_id:'c',type:'Hakedis',source:'goturu',ref_id:'s',amount:60000}];
  assert.equal(first(d).income,50000);assert.equal(first(d).income,operatingResult(d,range).revenue);
  assert.equal(first(d).price,null);d.cari_movements[0].amount=45000;
  assert.equal(first(d).result,null);
});
test('Alt müşteriye ek bedel ayrı gelir, ikinci fiziksel iş sayılmaz',()=>{
  const d=data();d.work_records.push({...d.work_records[0],id:'b',customer_id:'d',site_id:'s3',billing_only:true,physical_work_id:'w'});
  const m=run(d);assert.deepEqual(m.clients.map(c=>[c.count,c.income,c.result]),[[1,45000,6500],[0,45000,null]]);
});
test('Şantiye sahibine borç aktarılmaz, kayıtlar arası uyuşmazlık uyarılır',()=>{
  const d=data();d.work_records[0].customer_id='d';
  const m=run(d);assert.equal(m.clients.length,1);assert.equal(m.clients[0].cid,'d');assert.equal(m.clients[0].result,null);
});
test('Sıfır fiyat, fiyatsız iş, litre ve eksik işçilik birbirinden ayrılır',()=>{
  const d=data();const w=d.work_records[0];w.price_snapshot=null;
  assert.equal(first(d).result,null);
  w.price_snapshot=freeWorkSnapshot();w.no_charge=true;assert.equal(first(d).state,'loss');
  w.no_charge=false;w.customer_fuel_allowance_l=75;assert.equal(first(d).result,null);
  const e=data();e.personnel=[];assert.equal(first(e).result,null);
  const f=data();f.pending_fuel_records=[{id:'p',vehicle_id:'v',liters:50,date,reconciliation_status:'pending'}];assert.equal(first(f).price,null);
});
test('Taşeron işinin ilgili alış faturası olmadan sonuç üretilmez',()=>{
  const d=data();d.work_records[0].contractor_id='sub';d.fuel_records=[];
  assert.equal(first(d).result,null);
  d.payables=[{id:'bill',party_type:'contractor',party_id:'sub',date,items:[{work_record_id:'w',gross:35000}]}];
  assert.equal(first(d).result,10000);
});
test('Dönem ve hedef bozuksa güvenli durur',()=>{
  for(const invalid of [{from:'2026-12-05'},{to:'2026-12-05'},{from:'2026-02-30'},{margin:100},{margin:NaN}])
    assert.throws(()=>run(data(),invalid));
});
test('Önceki dönemin açık sözü bu aya gelir veya sıfır kâr olarak taşınmaz',()=>{
  const d=data();d.work_records[0].date='2026-11-15';d.fuel_records=[];
  const m=run(d,{notes:{c:{promise_date:'2026-11-30',promise_amount:4500}}});
  assert.equal(m.sites.length,0);
  assert.deepEqual([m.clients[0].due,m.clients[0].state,m.clients[0].result],[4500,'idle',null]);
});
test('Bu dönemki giderin faturası başka ayda ise ikinci masraf ve yanıltıcı katkı yok',()=>{
  const d=data();d.expense_records=[{id:'e',...r,amount:100}];
  d.payables=[{id:'b',source_store:'expense_records',source_id:'e',date:'2026-11-30',items:[{gross:100}]}];
  const g=first(d);assert.equal(g.result,null);assert.equal(g.actual,0);
});
