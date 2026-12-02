import assert from 'node:assert/strict';
import {financeQuality,explicitMoney} from '../js/finance-quality.js';
import {financePeriodSummary} from '../js/finance-chart.js';
import {financeWorkspaceTasks} from '../js/finance-workspace.js';
import {homeScope,homePriorities} from '../js/home-overview.js';
import {financeRange} from '../js/finance-scope.js';
import {executiveHome} from '../js/executive-home.js';
const opts={from:'2026-01-01',to:'2026-01-31',today:'2026-01-31'};
const w={id:'w',date:'2026-01-05',customer_id:'c',vehicle_id:'v',quantity:1,unit:'Saat',work_type:'JCB Çalışması',price_snapshot:{amount:10000,unit_price:10000,kdv_rate:20,kdv_included:false}};
const d={customers:[{id:'c',name:'TEST Müşteri'}],vehicles:[{id:'v',name:'TEST JCB'}],work_records:[w]};
assert.equal(financePeriodSummary(d,opts).profit,10000);
for(const patch of [{fuel_records:[{id:'f',date:w.date,vehicle_id:'v',liters:100,fuel_source:'Depo Tankı',total:null}]},{work_records:[w,{...w,id:'u',price_snapshot:null}]},{work_records:[{...w,contractor_id:'k'}]},{personnel:[{id:'p',salary:85000,pay_type:'Aylık'}],work_records:[{...w,personnel_id:'p'}]}]){const r=financePeriodSummary({...d,...patch},opts);assert.equal(r.profit,null);assert.equal(r.costIncomplete,true);}
// A recorded employer liability is not doubled when paid; VAT explicit totals are normalized.
const bill={id:'b',date:w.date,due_date:w.date,party_type:'contractor',party_id:'k',status:'Onaylandı',net_total:10000,tax_total:2000,gross_total:12000,items:[{work_record_id:'w'}]};
const complete={...d,contractors:[{id:'k',name:'TEST Kiralayan'}],work_records:[{...w,contractor_id:'k'}],payables:[bill],supplier_payments:[{id:'p',date:'2026-01-06',amount:3000,party_type:'contractor',party_id:'k',payable_id:'b'}]};
const r=financePeriodSummary(complete,opts);assert.equal(r.cost,12000);assert.equal(r.quality.costNet,10000);assert.equal(r.profit,0);assert.equal(r.quality.pendingRent.length,0);
const cancel={...complete,payables:[{...bill,status:'İptal'}]};assert.equal(financeQuality(cancel,opts).pendingRent.length,1);
const future={...complete,payables:[{...bill,date:'2026-02-01'}]};assert.equal(financeQuality(future,opts).pendingRent.length,1);
const withFuel={...d,fuel_records:[{id:'f',date:w.date,liters:100,fuel_source:'Müşteri Verdi'}]};assert.equal(financeQuality(withFuel,opts).unknownFuel.length,0);
assert.equal(explicitMoney({kdv_rate:20,kdv_included:true},1200).net,1000);assert.equal(explicitMoney({kdv_rate:null},1200),null);assert.equal(explicitMoney({kdv_unknown:true,kdv_rate:20,kdv_included:true},1200),null);
assert.equal(financePeriodSummary({...d,expense_records:[{id:'e',date:w.date,amount:500,category:'TEST'}]},opts).profit,null);
const task=financeWorkspaceTasks({...d,work_records:[{...w,price_snapshot:null}]},{...opts,summary:{unpriced:1}}).find(t=>t.key==='price');assert.match(task.href,/from=2026-01-01/);assert.match(task.href,/to=2026-01-31/);
assert.ok(financeRange({from:'2026-02-31',to:'2026-03-01'},'2026-03-01').error);
assert.equal(homeScope({period:'week'},'2026-01-07').from,'2026-01-01');assert.equal(homePriorities({tasks:[{title:'TEST',href:'#/depo'}]},{items:[{text:'TEST stok',href:'#/depo'}]}).length,1);
const e=executiveHome(complete,{today:'2026-01-05'});assert.equal(e.nearAmount,12000); // future payment excluded
const before=JSON.stringify(complete);financePeriodSummary(complete,opts);assert.equal(JSON.stringify(complete),before);
console.log('home-finance158 PASS: unknown fuel/rental/payroll/prices, VAT, native cost/payment, cancelled/future bills, scopes, debt and no mutations');
