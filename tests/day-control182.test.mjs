import test from 'node:test';
import assert from 'node:assert/strict';
import * as close from '../js/day-close-core.js';
import {pendingCustomerCash} from '../js/executive-home.js';
const date='2026-12-24', next='2026-12-25', prior='2026-12-23';
const work={date,id:'w',customer_id:'c',vehicle_id:'v',unit:'Sefer',work_type:'Hafriyat Nakliye',quantity:3};
function data(extra={}) {
  return {customers:[{id:'c',name:'TEST A'},{id:'b',name:'TEST B'}],vehicles:[{id:'v',name:'TEST Araç'}],
    work_records:[work],cash_records:[],expense_records:[],maintenance_records:[],personnel:[],fuel_records:[],hakedis:[],...extra};
}
const checks=d=>close.dayCloseChecks(d,{date}).items.map(x=>x.text).join('|');
test('Kendi depomuzda fiş aranmaz, açık sıfır fiyat eksik sayılmaz',()=>{
  const d=data({dump_sites:[{id:'yard',own_yard:true}],work_records:[{...work,dump_site_id:'yard',price_snapshot:{amount:0}}]});
  assert.doesNotMatch(checks(d),/Eksik:|fiyatı yok/);
});
test('Araç ve depoya teslim aynı alacaktan düşer, yarınki kayıt bugünü değiştirmez',()=>{
  const d=data({work_records:[{...work,customer_fuel_allowance_l:225}],
    fuel_records:[{id:'f',date,customer_id:'c',vehicle_id:'v',fuel_source:'Müşteri Verdi',liters:25}],
    fuel_tank_movements:[{id:'t',date,customer_id:'c',move_type:'GİRİŞ',liters:200}]});
  d.work_records[0].date=prior;d.fuel_records[0].date='2026-12-20';
  assert.doesNotMatch(checks(d),/mazot alınmadı/);
  d.fuel_tank_movements[0].date=next;
  assert.match(checks(d),/200 L mazot alınmadı/);
});
test('Fiyat, fiş ve benzerlik ayrı değerlendirilir, kayıtlar değişmez',()=>{
  const d=data({work_records:[{...work,dump_site_id:'a',slip_no:'R-123'},{...work,id:'w2',dump_site_id:'a',slip_no:'R123'},
      {...work,id:'w3',billing_only:true},{...work,id:'w4',deleted_at:date},{...work,id:'w5',date:next}],
    documents:[{id:'d',owner_type:'work',owner_id:'w',category:'Döküm Fişi',doc_no:'R124'}]});
  const copy=structuredClone(d), c=close.controlRows(d,date);
  assert.deepEqual(d,copy);assert.equal(c.works.length,2);assert.equal(c.unpriced.length,2);
  assert.deepEqual(c.tickets.map(x=>x.missing),[1,2]);assert.equal(c.similar.length,1);
  assert.deepEqual(c.similar[0].map(x=>x.id),['w','w2']);
});
test('Ayrı müşterilerin mazot alacağı ve fazlası birbirine mahsup edilmez',()=>{
  const d=data({work_records:[{...work,customer_fuel_allowance_l:150.125}],
    fuel_tank_movements:[{id:'t',date,customer_id:'b',move_type:'GİRİŞ',liters:50}]});
  const c=close.controlRows(d,date);
  assert.equal(c.earned,150.125);assert.equal(c.excess,50);
  d.fuel_tank_movements[0].liters='?';assert.equal(close.controlRows(d,date).earned,null);
});
test('Kasaya teslim bildirimi teslim değildir. Gelecek, silinmiş ve banka ayrı',()=>{
  const cash=(id,amount,cash_status,extra={})=>({id,date,amount,cash_status,cash_type:'Müşteriden Para Alındı',...extra});
  const d=data({cash_records:[cash('a',10.05,'PERSONELDE'),cash('b',3,'TESLIM_BILDIRILDI',{date:prior}),cash('c',8,'BANKADA'),cash('d',100,'PERSONELDE',{date:next}),cash('e',55,'PERSONELDE',{deleted_at:date})]});
  assert.deepEqual(pendingCustomerCash(d,date),{total:13.05,personnel:10.05,reported:3});
  assert.deepEqual(close.controlRows(d,date).cash.map(x=>x.id),['a','b']);
  assert.doesNotMatch(checks(d),/100/);
});
test('Farklı döküm yerleri, kapalı hakediş, yarınki fiş ve ayrı ücret satırı',()=>{
  const d=data({work_records:[{...work,dump_site_id:'x',slip_no:'Y-111'},{...work,id:'w2',dump_site_id:'y'},
   {...work,id:'w3',dump_site_id:'x',slip_no:'Y-111',date:next}],
   hakedis:[{id:'h',status:'Kesinleşti',customer_id:'c',items:[{work_record_id:'w'}]}]});
  assert.doesNotMatch(checks(d),/Aynı fiş no/);
  const c=close.controlRows(d,date);
  assert.equal(c.similar.length,0);assert.deepEqual(c.unpriced.map(x=>x.id),['w2']);
});
