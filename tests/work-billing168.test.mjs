import assert from 'node:assert/strict';
import {test} from 'node:test';
import {billingStamp,billingPreview,createBillingPlan,linkExistingBillingPlan,assertBillingState,assertBillingChanges,assertBillingRestore} from '../js/work-billing-core.js';
import {exploreWorks,workCSV} from '../js/work-explorer.js';
import {businessOverview} from '../js/business-overview.js';
import {closingSummary} from '../js/enterprise-core.js';
import {buildReport} from '../js/report-core.js';
import {customerReportData} from '../js/customer-report.js';
import {dumpFee} from '../js/dump-fees.js';
import {repeatWork,latestWork} from '../js/work-repeat.js';
import {compatibleSlipWork} from '../js/digital-slip-core.js';
import {assertHakedisSources,captureHakedisSources} from '../js/hakedis-validation.js';
const date='2026-12-14';
const fixture=()=>({work_records:[{id:'physical',date,customer_id:'origin',site_id:null,vehicle_id:'truck',personnel_id:'driver',work_type:'Hafriyat Nakliye',material:'Kum',unit:'Sefer',quantity:2,description:'TEST kaynak → TEST varış',price_snapshot:{unit_price:13000,kdv_rate:20,kdv_included:false,amount:26000}}],customers:[{id:'origin',name:'TEST kaynak'},{id:'recipient',name:'TEST varış'}],vehicles:[{id:'truck',name:'TEST araç'}],personnel:[{id:'driver',name:'TEST şoför'}],sites:[],hakedis:[],slips:[],cash_records:[],dump_entries:[],payables:[],cost_allocations:[]});
const fields=d=>({physical_work_id:'physical',source_stamp:billingStamp(d.work_records[0]),customer_id:'recipient',unit_price:'5000',kdv_rate:'20',kdv_included:false});
const child=d=>createBillingPlan(d,fields(d)).record;
test('one physical movement, two customer prices: no mutation, physical totals unchanged, both financial amounts retained',()=>{
 const d=fixture(),before=structuredClone(d),r=child(d);assert.deepEqual(d,before);d.work_records.push(r);
 assert.equal(r.price_snapshot.amount,10000);assert.equal(r.price_snapshot.total,12000);assert.equal(d.work_records[0].price_snapshot.amount,26000);
 assert.deepEqual(closingSummary(d,date).units,{Sefer:2});assert.equal(closingSummary(d,date).work_count,1);
 const ex=exploreWorks(d.work_records);assert.equal(ex.physicalCount,1);assert.equal(ex.billingCount,1);assert.equal(ex.units.Sefer,2);
 const overview=businessOverview(d,{today:date});assert.equal(overview.totals.works,1);assert.equal(overview.units.Sefer,2);assert.equal(overview.totals.value,36000);
 const rep=buildReport(d,{k:'arac',id:'truck',from:date,to:date,today:date});assert.equal(new Map(rep.kpis).get('İş sayısı'),'1');assert.equal(new Map(rep.kpis).get('Miktar'),'2 sefer');assert.equal(new Map(rep.kpis).get('Ek müşteri bedeli'),'1');
 const cr=customerReportData(d,'recipient',{today:date,from:date,to:date});assert.equal(cr.totals.works,0);assert.equal(cr.totals.billing,1);assert.equal(cr.totals.workTotal,10000);assert.equal(cr.units.Sefer,undefined);
 assert.equal(dumpFee(d,r),null);assert.match(workCSV(d.work_records),/Fiziksel miktar/);assert.equal(latestWork([r]),null);assert.throws(()=>repeatWork(r,d),/tekrarlanamaz/);assert.equal(compatibleSlipWork({...r,work_record_id:null},r),false);
});
test('explicit VAT and safe numbers; included tariff uses original gross basis, never double netting',()=>{
 const d=fixture();for(const key of ['unit_price','kdv_rate'])for(const bad of [null,undefined,'',' ',true,false,[],{},NaN,Infinity,-Infinity])assert.throws(()=>billingPreview(d,{...fields(d),[key]:bad}));
 for(const bad of [null,'false',0])assert.throws(()=>billingPreview(d,{...fields(d),kdv_included:bad}));
 assert.throws(()=>billingPreview(d,{...fields(d),unit_price:-1}));assert.throws(()=>billingPreview(d,{...fields(d),kdv_rate:101}));
 const r=createBillingPlan(d,{...fields(d),unit_price:6000,kdv_included:true}).record;assert.equal(r.price_snapshot.amount,12000);assert.equal(r.price_snapshot.total,12000);
 assert.equal(createBillingPlan(d,{...fields(d),unit_price:0}).record.price_snapshot.amount,0);
});
test('repeat save idempotence and conflicting duplicates; stale source and self-customer forbidden',()=>{
 const d=fixture(),f=fields(d),r=child(d);d.work_records.push(r);assert.equal(createBillingPlan(d,f).existing.id,r.id);assert.throws(()=>createBillingPlan(d,{...f,unit_price:6000}));
 assert.throws(()=>createBillingPlan(d,{...f,customer_id:'origin'}));d.work_records[0].description+=' changed';assert.throws(()=>createBillingPlan(d,f),/değişmiş/);
});
test('physical scope cannot drift or disappear; no generic marker forgery or orphan restore; legacy unchanged',()=>{
 const d=fixture(),r=child(d);d.work_records.push(r);for(const patch of [{quantity:3},{vehicle_id:'other'},{customer_id:'other'},{deleted_at:'2026-12-15'}])assert.throws(()=>assertBillingChanges(d,[{store:'work_records',row:{...d.work_records[0],...patch}}]));
 assert.throws(()=>assertBillingChanges(fixture(),[{store:'work_records',row:r}]));
 assert.throws(()=>assertBillingRestore(d,fixture()));assert.throws(()=>assertBillingRestore(d,{...d,work_records:[d.work_records[0],{...r,deleted_at:'2026-12-15'}]}));assertBillingRestore(d,structuredClone(d));
 const legacy=fixture(),s=JSON.stringify(legacy);assertBillingState(legacy);assert.equal(JSON.stringify(legacy),s);
 for(const patch of [{dump_cost:100},{dump_site_id:'dump'},{slip_id:'slip'},{customer_fuel_allowance_l:75}])assert.throws(()=>assertBillingState({...d,work_records:[d.work_records[0],{...r,...patch}]}));
});
test('explicit existing-row linking preserves id, price and all old fields; paid, claimed, signed, mismatched rows stay intact',()=>{
 const d=fixture(),old={...d.work_records[0],id:'legacy-fee',customer_id:'recipient',description:'TEST additional fee',price_snapshot:{unit_price:5000,kdv_rate:20,kdv_included:false,amount:10000,kdv:2000,total:12000}};d.work_records.push(old);
 const f={physical_work_id:'physical',source_stamp:billingStamp(d.work_records[0]),existing_work_id:old.id,existing_stamp:billingStamp(old)};
 const next=linkExistingBillingPlan(d,f).record;assert.deepEqual(next.price_snapshot,old.price_snapshot);assert.equal(next.id,old.id);assert.equal(old.billing_only,undefined);
 const linked={...d,work_records:[d.work_records[0],next]};assert.equal(exploreWorks(linked.work_records).units.Sefer,2);
 for(const [store,row]of [['cash_records',{work_record_id:old.id}],['hakedis',{status:'Kesinleşti',items:[{work_record_id:old.id}]}],['slips',{status:'İmzalandı',work_record_id:old.id}]])assert.throws(()=>linkExistingBillingPlan({...d,[store]:[row]},f));
 for(const patch of [{date:'2026-12-13'},{personnel_id:'other'},{vehicle_id:'other'},{quantity:1},{price_snapshot:null}]){const changed={...old,...patch};assert.throws(()=>linkExistingBillingPlan({...d,work_records:[d.work_records[0],changed]},{...f,existing_stamp:billingStamp(changed)}));}
});
test('independent customer claims preserve ownership, double claim locks and physical source protection',()=>{
 const d=fixture(),r=child(d);d.work_records.push(r);
 const claim=w=>({id:'claim-'+w.id,status:'Taslak',customer_id:w.customer_id,date_from:date,date_to:date,items:captureHakedisSources([{work_record_id:w.id,unit:w.unit,quantity:w.quantity,...w.price_snapshot}],d.work_records)});
 assertHakedisSources(claim(d.work_records[0]),d);assertHakedisSources(claim(r),d);
 const primary=claim(d.work_records[0]);primary.status='Kesinleşti';d.hakedis.push(primary);assertHakedisSources(claim(r),d);
 const other=claim(r);other.id='other';d.hakedis.push(other);assert.throws(()=>assertHakedisSources(claim(r),d),/başka hakedişe/);
});

test('legacy fee snapshot without derived tax totals links without repricing or adding fields',()=>{
 const d=fixture(),old={...d.work_records[0],id:'legacy',customer_id:'recipient',price_snapshot:{unit_price:5000,amount:10000,kdv_rate:20,kdv_included:false}};d.work_records.push(old);
 const next=linkExistingBillingPlan(d,{physical_work_id:'physical',source_stamp:billingStamp(d.work_records[0]),existing_work_id:old.id,existing_stamp:billingStamp(old)}).record;
 assert.deepEqual(next.price_snapshot,old.price_snapshot);assertBillingState({...d,work_records:[d.work_records[0],next]});
 for(const bad of [null,true,false,NaN,Infinity])assert.throws(()=>assertBillingState({...d,work_records:[d.work_records[0],{...next,price_snapshot:{...next.price_snapshot,amount:bad}}]}));
});
