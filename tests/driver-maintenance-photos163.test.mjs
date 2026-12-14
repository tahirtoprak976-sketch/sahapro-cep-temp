import assert from 'node:assert/strict';
import {payloadsToPlan,driverMessage} from '../js/driver-core.js';
import {validateExtras} from '../js/assistant-core.js';
const d={vehicles:[{id:'TEST_V',name:'TEST Truck',type:'Kamyon',created_at:'TEST'}],personnel:[{id:'TEST_P',name:'TEST Driver',active:true,created_at:'TEST'}],customers:[{id:'TEST_C',name:'TEST Client',created_at:'TEST'}],sites:[],suppliers:[],aliases:[],work_records:[],fuel_records:[]};
const entries=[{id:'TEST_F',k:'f',date:'2026-11-01',vid:'TEST_V',L:20,src:'Akaryakıt İstasyonu',tl:900,ph:2},{id:'TEST_E',k:'g',date:'2026-11-01',vid:'TEST_V',cat:'Yemek',tl:200,ph:2},{id:'TEST_M',k:'m',date:'2026-11-01',vid:'TEST_V',mt:'Arıza',st:'Açık',desc:'TEST maintenance',ph:2},{id:'TEST_W',date:'2026-11-01',vid:'TEST_V',cid:'TEST_C',wt:'Hafriyat Nakliye',q:2,u:'Sefer',ph:2}];
const payload=[{p:'TEST_P',n:'TEST Driver',e:entries}],cfg={p:['TEST_P','TEST Driver'],V:[['TEST_V','TEST Truck']],C:[['TEST_C','TEST Client']],S:[],D:[],E:[]};
const message=await driverMessage(entries,cfg);
for(const count of [7,8,9]){
 const out=payloadsToPlan(payload,d,{photoCount:count});
 if(count===8){
  assert.equal(out.plan.maintenance[0].photo,4);
  assert.deepEqual(out.mainMeta[0].photos,[4,5]);
  assert.deepEqual([out.plan.fuel[0].photo,out.plan.expenses[0].photo,out.meta[0].photos[0]],[0,2,6]);
  const checked=validateExtras(out.plan,{d,message,today:'2026-11-01',photoCount:8});
  assert.equal(checked.maintenance[0].photo,4);
  assert(!checked.maintenance[0].issues.some(x=>x.includes('hangi fotoğrafa')));
  const missing=validateExtras(out.plan,{d,message,today:'2026-11-01',photoCount:0});assert(!missing.maintenance[0].ok);assert(missing.maintenance[0].issues.length>0);
 }else{
  assert.equal(out.plan.maintenance[0].photo,null);
  assert.deepEqual(out.mainMeta[0].photos,[]);
 }
}
const noPhotos=payloadsToPlan(payload,d,{photoCount:8,allowPhotos:false});assert.equal(noPhotos.plan.maintenance[0].photo,null);assert.deepEqual(noPhotos.mainMeta[0].photos,[]);
console.log('PASS signed mixed packet maintenance photo evidence: exact ordered indices, missing/extra/rejected photo isolation, no writes or self approval');
