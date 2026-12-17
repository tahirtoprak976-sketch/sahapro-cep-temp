import assert from 'node:assert/strict';
import {build,items} from '../js/field-core.js';
import {todayStr,WORK_UNITS,nextCashStatus} from '../js/core.js';
const day=todayStr(),d={personnel:[{id:'p'},{id:'other'}],vehicles:[{id:'v',type:'Mobil Vinç'}],
 customers:[{id:'c',fuel_per_trip:75},{id:'x'}],sites:[{id:'s',customer_id:'c'}],
 work_records:[],price_book:[],dump_sites:[],quarries:[]};
const r={day,kind:'work',state:'pending',unit:'Sefer',quantity:2};
const v={customer:'c',vehicle:'v',site:'s',type:'Vinç Çalışması',person:'p'};
assert.throws(()=>build(d,r,v),/150 L/);
assert.throws(()=>build(d,r,{...v,type:'Diğer'}),/150 L/);
assert.equal(build(d,r,{...v,fuelScope:'apply'}).fields.customer_fuel_allowance_l,150);
d.price_book=[{unit:'Saat',price:1000,work_type:v.type},{unit:'Sefer',price:4500}];
for(const unit of WORK_UNITS){
 const {fields}=build(d,{...r,unit,quantity:unit==='Yevmiye'?1:unit==='m³'?2.125:2},{...v,fuelScope:'skip'});
 assert.equal(fields.customer_fuel_allowance_l,undefined);
 assert.equal(fields.price_snapshot?.amount,unit==='Saat'?2000:undefined);
}
for(const unit of ['Sefer','Adet'])assert.throws(()=>build(d,{...r,unit,quantity:1.1},v),/miktar/);
d.price_book.push({unit:'Adet',price:650,vehicle_id:'v'});
assert.equal(build(d,{...r,unit:'Adet'},v).fields.price_snapshot.amount,1300);
const reports=[{...r,id:'job',proposal:{customer:'TEST'}}];
const [job,cash]=items({manager:true,reports,tasks:[],directory:{customers:[],sites:[]},requests:[],archive:[],
 links:[{id:'job',kind:'work',done:true}],cash:[{id:'notice',report_id:'job',day,state:'pending',payer:'TEST',kurus:250025,custody:'reported'}]});
assert.equal(job.id,'job');
assert.throws(()=>build(d,cash,v),/eşleşmeli/);
d.linkedWorkId='w';
d.work_records=[{id:'w',date:day,customer_id:'c',personnel_id:'p'}];
for(const change of [{customer:'x'},{person:'other'}])assert.throws(()=>build(d,cash,{...v,...change}),/eşleşmeli/);
assert.throws(()=>build(d,{...cash,workDone:false},v),/Önce/);
assert.throws(()=>build(d,{...cash,custody:'safe'},v));
const {fields}=build(d,cash,v);
assert.equal(fields.cash_status,'TESLIM_BILDIRILDI');
assert.equal(nextCashStatus(fields.cash_status),'KASAYA_TESLIM_EDILDI');
assert.equal(fields.amount,2500.25);
assert.equal(build(d,{...cash,custody:'worker'},v).fields.cash_status,'PERSONELDE');
console.log('PASS 6 units, crane scope, explicit fuel, linked work, wrong customer/staff and separate delivery');
