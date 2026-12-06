import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const time=process.env.FUEL_TIME;
if(time){
 const RealDate=Date,stamp=RealDate.parse(time);
 globalThis.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[stamp]));}static now(){return stamp;}};
 const {todayStr}=await import('../js/core.js');
 const {readFuelDeliveryPacket,fuelDeliveryPlan}=await import('../js/fuel-delivery-core.js');
 const today=todayStr(),customer={id:'TEST-C163',name:'TEST Client163',fuel_rules:[{unit:'Sefer',per:75}]};
 assert.equal(today,'2026-12-06');
 const packet={format:'SAHAPRO_FUEL_DELIVERY_V1',id:'11111111-1111-4111-8111-111111111111',approved:{confirmed:true,at:new Date().toISOString(),summary:'TEST local midnight'},customer:customer.name,receipts:[{source_key:'TEST-LOCAL163',date:today,liters:0.125,description:'TEST',allocations:[{target:'tank',vehicle:null,personnel:'TEST Person163',liters:0.125}]}]};
 assert.doesNotThrow(()=>readFuelDeliveryPacket(packet),'LOCAL_RECEIPT_DATE: today must use the device day, not UTC yesterday');
 if(!process.env.FUEL_BOUNDARY_ONLY){
  const {customerFuelStatement,fuelStatementSummary}=await import('../js/customer-fuel-statement.js');
  const {customerFuelLedger,fuelLedgers,fuelStatementText}=await import('../js/assistant-rules.js');
  const {customerReportData,customerReportSpec,panelModel,periodRange}=await import('../js/customer-report.js');
  const data={customers:[customer],personnel:[{id:'TEST-P163',name:'TEST Person163'}],work_records:[{id:'TEST-W163',date:today,customer_id:customer.id,quantity:1,unit:'Sefer',customer_fuel_allowance_l:75.125},{id:'TEST-FUTURE163',date:'2026-12-07',customer_id:customer.id,quantity:1,unit:'Sefer',customer_fuel_allowance_l:900}],fuel_records:[],fuel_tank_movements:[]};
  const snapshot=JSON.stringify(data),s=customerFuelStatement(data,customer.id),ledger=customerFuelLedger(data,customer.id),report=customerReportData(data,customer.id),spec=JSON.stringify(customerReportSpec(report)),text=fuelStatementText(data,customer.id),panel=JSON.stringify(panelModel(report));
  assert.equal(customerReportData(data,customer.id,{today:'2026-12-05'}).fuelStatement.to,'2026-12-05');
  assert.equal(s.as_of_date,today);assert.equal(s.to,today);assert.equal(report.fuelStatement.as_of_date,today);
  assert.equal(ledger.balance,75.125);assert.equal(ledger.balance,s.current_balance_l);assert.equal(fuelLedgers(data)[0].balance,75.125);
  assert.equal(fuelDeliveryPlan(packet,data).balance_before_l,75.125);
  for(const [k,v] of fuelStatementSummary(s)){assert(spec.includes(k)&&spec.includes(v));assert(text.includes(k+': '+v));assert(panel.includes(k)&&panel.includes(v));}
  assert.deepEqual(periodRange('last'),{from:'2026-11-01',to:'2026-11-30',label:'Geçen ay'});
  assert.throws(()=>readFuelDeliveryPacket({...packet,receipts:[{...packet.receipts[0],date:'2026-12-07'}]}));
  assert.equal(JSON.stringify(data),snapshot);
 }
 console.log('PASS Istanbul '+new Date().toTimeString().slice(0,5));
}else{
 for(const instant of ['2026-12-05T21:01:00Z','2026-12-05T23:59:00Z','2026-12-06T00:00:00Z']){
  const run=spawnSync(process.execPath,[fileURLToPath(import.meta.url)],{env:{...process.env,TZ:'Europe/Istanbul',FUEL_TIME:instant},encoding:'utf8'});
  assert.equal(run.status,0,run.stdout+run.stderr);process.stdout.write(run.stdout);
 }
 if(!process.env.FUEL_BOUNDARY_ONLY){
  const {customerFuelLedger}=await import('../js/assistant-rules.js');
  const {customerDirectoryTotals}=await import('../js/customer-directory.js');
  assert.equal(customerDirectoryTotals([{balance:0,fuel:{balance:0.125}}]).fuel,0.125);
  const {customerFuelStatement,customerFuelReceiptPreview,assertCustomerFuelReceiptApproval}=await import('../js/customer-fuel-statement.js');
  const data={work_records:[{id:'TEST-W',date:'2026-12-01',customer_id:'TEST-C',unit:'Sefer',quantity:9,customer_fuel_allowance_l:675}],fuel_records:[],fuel_tank_movements:[]};
  const legacy=customerFuelLedger({work_records:[{id:'TEST-UNDATED',customer_id:'TEST-C',unit:'Sefer',quantity:1,customer_fuel_allowance_l:75}],fuel_records:[],fuel_tank_movements:[]},'TEST-C');assert.equal(legacy.balance,75);assert(legacy.quality_issues.some(q=>q.code==='UNDATED_LEGACY'));
  const fields={date:'2026-12-02',customer_id:'TEST-C',liters:525},p=customerFuelReceiptPreview(data,fields),approval={...p,excessConfirmed:false,duplicateReviewed:false};
  assertCustomerFuelReceiptApproval(data,fields,approval);
  assert.throws(()=>assertCustomerFuelReceiptApproval(data,{...fields,vehicle_id:'TEST_OTHER'},approval),e=>e.code==='FUEL_RECEIPT_RECONFIRM');
  const zero={...data,fuel_records:[{id:'TEST_ZERO',date:'2026-12-02',customer_id:'TEST-C',liters:0,fuel_source:'Müşteri Verdi'}]};assert.equal(customerFuelLedger(zero,'TEST-C').balance,null);assert.equal(customerFuelStatement(zero,'TEST-C').current_balance_l,null);
  const changed=structuredClone(data);changed.fuel_records.push({id:'TEST-F',date:'2026-12-02',customer_id:'TEST-C',fuel_source:'Müşteri Verdi',liters:100});
  assert.throws(()=>assertCustomerFuelReceiptApproval(changed,fields,approval),e=>e.code==='FUEL_RECEIPT_RECONFIRM');
  const similar=customerFuelReceiptPreview(changed,{...fields,liters:100});assert(similar.similar);assert.throws(()=>assertCustomerFuelReceiptApproval(changed,{...fields,liters:100},similar),/incelemesi/);
  const excess=customerFuelReceiptPreview(changed,{...fields,liters:1000});assert.equal(excess.after,-425);assert.throws(()=>assertCustomerFuelReceiptApproval(changed,{...fields,liters:1000},excess),/ayrıca/);
  assertCustomerFuelReceiptApproval(changed,{...fields,liters:1000},{...excess,excessConfirmed:true});
  assert.equal(customerFuelLedger(changed,'TEST-C').balance,customerFuelStatement(changed,'TEST-C').current_balance_l);
 }
 console.log('fuel final acceptance163 PASS: local boundary, report/text/panel/delivery parity, legacy API precision, stale/duplicate/excess confirmation');
}
