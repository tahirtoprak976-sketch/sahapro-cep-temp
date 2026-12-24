import assert from 'node:assert/strict';
import {test} from 'node:test';
import {quoteCalc,quoteRecord} from '../js/quote-core.js';
const complete={unit:'Sefer',quantity:3,dump:2000,dump_expected:true,fuel_l:20,fuel_price:50,extra:500,margin:20,kdv:20};
test('missing mandatory costs never produce profit, floor or a cost-based sell price',()=>{
 for(const patch of [{dump:null},{fuel_l:null},{fuel_price:null},{extra:0},{fuel_l:-1},{extra:-500}]){
  const c=quoteCalc({...complete,...patch});
  assert.equal(c.costIncomplete,true,JSON.stringify(patch));
  for(const k of ['floor','byCost','suggest','suggestNet','total','profitPerUnit','profitTotal'])assert.equal(c[k],null,k);
 }
});
test('history is context only when costs are unverified',()=>{
 const c=quoteCalc({...complete,dump:null,history:{customer:{last:9000}}});
 assert.equal(c.suggest,null);assert.throws(()=>quoteRecord({}, {input:complete,calc:c}));
});
test('valid complete quote preserves calculations',()=>{
 const c=quoteCalc(complete);assert.equal(c.costIncomplete,false);assert.equal(c.cost.total,3500);assert.equal(c.suggest,4200);assert.equal(c.profitTotal,2100);
});
test('historical per-trip litres cannot prefill litres per tonne',async()=>{
 const {fuelPerUnit}=await import('../js/quote-core.js');
 const date='2026-12-24',d={vehicles:[{id:'V',type:'Tır'}],work_records:[{id:'W',date,vehicle_id:'V',unit:'Sefer',quantity:5}],fuel_records:[{id:'F',date,vehicle_id:'V',liters:100}]};
 assert.equal(fuelPerUnit(d,{vehicle_id:'V',today:date,unit:'Sefer'}).per,20);
 assert.equal(fuelPerUnit(d,{vehicle_id:'V',today:date,unit:'Ton'}),null);
});
