import assert from 'node:assert/strict';
import {test} from 'node:test';
import {jobCosts} from '../js/job-cost.js';
import {jobReport} from '../js/job-core.js';
const date='2026-12-24',deal={basis:'Sefer',price:10000,kdv_rate:0,kdv_included:false,start_date:'2026-12-01',status:'Açık'};
const A={id:'A',customer_id:'C',deal},B={id:'B',customer_id:'C',deal};
const w=(id,site)=>({id,site_id:site,customer_id:'C',vehicle_id:'V',date,unit:'Sefer',quantity:3,price_snapshot:{amount:30000,kdv_rate:0,kdv_included:false}});
const d={sites:[A,B],work_records:[w('WA','A'),w('WB','B')],cari_movements:[{id:'C1',customer_id:'C',type:'Tahsilat',amount:-6000,date}],cash_records:[{id:'R',customer_id:'C',cash_type:'Müşteriden Para Alındı',date,amount:6000}],hakedis:[{id:'H',customer_id:'C',site_id:'A',status:'Kesinleşti',grand_total:30000,items:[{work_record_id:'WA',site_id:'A'}]}],receivable_plans:[{id:'P',customer_id:'C',hakedis_id:'H',installments:[{id:'I',amount:30000}]}],settlement_allocations:[{id:'S',customer_id:'C',plan_id:'P',receipt_id:'R',installment_id:'I',amount:375.25,date}]};
const calc=(data,site=A)=>jobCosts(data,site,jobReport(data,site,{today:date}),{today:date});
test('customer total is not duplicated across sites; only explicit allocation is attributed, without writing',()=>{
 const before=structuredClone(d),a=calc(d),b=calc(d,B);assert.equal(a.paid,6000);assert.equal(b.paid,6000);assert.equal(a.sitePaid,375.25);assert.equal(b.sitePaid,0);assert.deepEqual(d,before);
});
test('mixed-site claim, over-allocation and duplicate allocation never count',()=>{
 for(const change of [x=>x.hakedis[0].items.push({work_record_id:'WB',site_id:'B'}),x=>x.settlement_allocations[0].amount=6001,x=>x.settlement_allocations.push({...x.settlement_allocations[0]})]){
  const copy=structuredClone(d);change(copy);assert.equal(calc(copy).sitePaid,0);
 }
});
test('missing fuel and labor suppress profit, margin and unit cost',()=>{
 const c=calc(d);assert.equal(c.costIncomplete,true);for(const key of ['profit','margin','costPerM3','profitPerM3'])assert.equal(c[key],null,key);
});
