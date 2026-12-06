import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {WORK_UNITS,WORK_TYPES} from '../js/core.js';
import {priceSnapshot} from '../js/business.js';

// Execute the production form's actual work-type event handlers, not a copy of
// their policy. The same first assertion fails on unchanged v3.10.57.
const source=readFileSync(new URL('../js/m-work.js',import.meta.url),'utf8');
const begin=source.includes('  let workUnitChosen')?source.indexOf('  let workUnitChosen'):source.indexOf('  const dynamicWork =');
const block=source.slice(begin,source.indexOf('  const customerSelect =',begin));
function formFor(type,initial=''){
 const fields={};
 for(const key of ['work_type','unit','dump_area','dump_site_id','quarry','quarry_id','material']){
  const label={textContent:''},field={hidden:false,querySelector:()=>label};
  fields[key]={value:key==='work_type'?type:key==='unit'?initial||'Sefer':'',options:key==='unit'?WORK_UNITS.map(value=>({value,hidden:false})):[],handlers:{},addEventListener(event,handler){this.handlers[event]=handler;},closest:()=>field};
 }
 vm.runInNewContext(block,{qs:selector=>fields[selector.match(/name=([^\]]+)/)[1]],form:{},v:{unit:initial},syncTime(){},jobDraw(){},updateBatch(){}});
 return fields;
}
for(const type of WORK_TYPES){
 const fields=formFor(type),unit=fields.unit;
 assert.deepEqual(unit.options.filter(o=>!o.hidden).map(o=>o.value),WORK_UNITS,'MANUAL_WORK_UNITS_RESTRICTED: '+type);
 for(const chosen of WORK_UNITS){
  unit.value=chosen;unit.handlers.change();
  fields.work_type.value='Vinç Çalışması';fields.work_type.handlers.change();
  assert.equal(unit.value,chosen,'Changing work type must not rewrite the explicitly selected unit');
 }
}
for(const type of ['Manitou Çalışması','Vinç Çalışması','Hafriyat Nakliye'])
 for(const unit of WORK_UNITS)assert.equal(formFor(type,unit).unit.value,unit,'Existing draft/repeat/edit unit must survive mounting');
assert.equal(formFor('Manitou Çalışması').unit.value,'Saat');
assert.equal(formFor('Hafriyat Nakliye').unit.value,'Sefer');

const rules=WORK_UNITS.filter(u=>u!=='Adet').map((unit,i)=>({id:'TEST_'+i,active:true,customer_id:'TEST_C',vehicle_id:'TEST_V',unit,price:(i+1)*100,kdv_rate:0,kdv_included:false}));
const before=JSON.stringify(rules);
for(const unit of WORK_UNITS){
 const result=priceSnapshot({customer_id:'TEST_C',vehicle_id:'TEST_V',work_type:'Manitou Çalışması',date:'2026-12-06',quantity:3,unit},rules,{});
 if(unit==='Adet')assert.equal(result,null,'Unknown unit price must not borrow the hourly rule or become free');
 else{const price=rules.find(r=>r.unit===unit).price;assert.equal(result.unit_price,price);assert.equal(result.amount,3*price);}
}
assert.equal(JSON.stringify(rules),before);
console.log('manual work units160 PASS: all work types offer six units; explicit and existing units survive; defaults retained; exact unit price or unknown; no mutation');
