import assert from 'node:assert/strict';
import {rentalAccount,rentalOwnerPatch,rentalCostURL} from '../js/rental-core.js';
const d={contractors:[{id:'a',name:'TEST araç sahibi'}],work_records:[{id:'w',contractor_id:'a'},{id:'pending',contractor_id:'a'},{id:'other',contractor_id:'b'}],payables:[{id:'bill',party_type:'contractor',party_id:'a',gross_total:12000,items:[{work_record_id:'w'}]},{id:'cancel',party_type:'contractor',party_id:'a',gross_total:999,status:'İptal'},{id:'supplier',party_type:'supplier',party_id:'a',gross_total:888}],supplier_payments:[{party_type:'contractor',party_id:'a',amount:3000},{party_type:'supplier',party_id:'a',amount:999}]};
const x=rentalAccount(d,'a');assert.equal(x.total,12000);assert.equal(x.paid,3000);assert.equal(x.remaining,9000);assert.deepEqual(x.pending.map(x=>x.id),['pending']);assert.equal(x.works.length,2);
assert.throws(()=>rentalOwnerPatch('Taşeron','missing',d.contractors));assert.throws(()=>rentalOwnerPatch('Taşeron','a',[{id:'a',active:false}]));assert.deepEqual(rentalOwnerPatch('Özmal','a',d.contractors),{ownership:'Özmal',contractor_id:null});assert.deepEqual(rentalOwnerPatch('Taşeron','a',d.contractors),{ownership:'Taşeron',contractor_id:'a'});
const url=rentalCostURL({id:'w',contractor_id:'a',customer_id:'c',vehicle_id:'v',date:'2026-01-05'});assert.match(url,/party_type=contractor/);assert.match(url,/work_record_id=w/);assert.match(url,/date=2026-01-05/);
// Reassigning vehicle ownership never moves a historical work or another party's debt.
d.vehicles=[{id:'v',contractor_id:'b'}];assert.equal(rentalAccount(d,'a').remaining,9000);assert.equal(rentalAccount(d,'b').total,0);
console.log('Rental owner, unpaid work, cancellation and party isolation PASS');
