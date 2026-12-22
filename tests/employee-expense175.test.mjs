import assert from 'node:assert/strict';
import {EMPLOYEE_EXPENSE_FORMAT,EMPLOYEE_EXPENSE_SOURCE,employeeExpensePlan,employeeExpenseAuthority,readEmployeeExpense} from '../js/employee-expense-core.js';
import {readApprovedPacket} from '../js/remote-approved-core.js';
import {paidDigest} from '../js/paid-work-core.js';
import {payrollFor} from '../js/payroll-core.js';
const packet=()=>({format:EMPLOYEE_EXPENSE_FORMAT,id:crypto.randomUUID(),approved:{confirmed:true,at:new Date().toISOString(),summary:'TEST explicit employee payment; reimbursement pending; no cash',paid_by_personnel:true,reimbursement_pending:true,no_cash:true},row:{source_key:'TEST-food175',date:'2026-01-17',personnel:'TEST employee175',customer:'TEST customer175',site:null,category:'Yemek',paid_amount:1234.5,vat_status:'unknown',description:'TEST ten days food, paid personally, not reimbursed',raw_message:'TEST original food payment'}});
const data=()=>({personnel:[{id:'p',name:'TEST employee175'}],customers:[{id:'c',name:'TEST customer175'}],sites:[],expense_records:[],meta:[],work_records:[],vehicles:[],fuel_records:[],fuel_tank_movements:[],cash_records:[],bank_movements:[],cari_movements:[],personnel_events:[],payroll_entries:[],attendance_records:[],maintenance_records:[]});
const p=packet(),digest=await paidDigest(p),d=data(),before=structuredClone(d);
assert.deepEqual(readApprovedPacket(p),p);
const plan=employeeExpensePlan(p,d,digest),e=plan.writes.expense_records[0];
assert.deepEqual(d,before);assert.deepEqual(Object.keys(plan.writes).sort(),['expense_records','meta']);
assert.equal(e.category,'Yemek');assert.equal(e.amount,1234.5);assert.equal(e.personnel_id,'p');assert.equal(e.customer_id,'c');assert.equal(e.payment_method,'Personel Ödedi');assert.equal(e.reimbursement_status,'Bekliyor');assert.equal(e.kdv_rate,null);assert.equal(e.net_amount,null);assert.equal(e.kdv_amount,null);assert.equal(e.vehicle_id,null);assert(!e.quarry_id);assert(!e.source_id);assert.deepEqual(e.history_source.original_row,p.row);
const saved={...d,expense_records:[e],meta:plan.writes.meta};
const pay=payrollFor(saved,d.personnel[0],'2026-01');assert.equal(pay.reimb,1234.5);assert.equal(pay.reimbItems.length,1);
assert(employeeExpensePlan(p,saved,digest).existing);assert.deepEqual(employeeExpensePlan(p,saved,digest).writes,{});
assert(employeeExpensePlan(p,{...saved,expense_records:[{...e,reimbursement_status:'Ödendi'}]},digest).existing);
for(const patch of [{deleted_at:new Date().toISOString()},{amount:1235},{payment_method:'Şirket Ödedi'},{personnel_id:'wrong'},{date:'2026-01-18'},{customer_id:null},{category:'Malzeme'},{kdv_rate:20},{history_source:{row_id:'other'}}])assert.throws(()=>employeeExpensePlan(p,{...saved,expense_records:[{...e,...patch}]},digest));
assert.throws(()=>employeeExpensePlan(p,saved,'different'),/farklı/);
for(const amount of [null,NaN,Infinity,-1,0,'1234.5',1.001,1e10]){const v=packet();v.row.paid_amount=amount;assert.throws(()=>readEmployeeExpense(v));}
for(const key of ['confirmed','paid_by_personnel','reimbursement_pending','no_cash']){const v=packet();v.approved[key]=false;assert.throws(()=>readEmployeeExpense(v));}
for(const patch of [{category:'Malzeme'},{vat_status:'confirmed'},{date:'2026-02-30'},{personnel:''},{site:'orphan',customer:null},{customer:undefined},{paid_amount:1234.5,quarry:'fake'}]){const v=packet();Object.assign(v.row,patch);assert.throws(()=>readEmployeeExpense(v));}
const expired=packet();expired.approved.at=new Date(Date.now()-8*86400000).toISOString();assert.throws(()=>readEmployeeExpense(expired));
for(const field of ['personnel','customers']){assert.throws(()=>employeeExpensePlan(p,{...d,[field]:[]},digest));assert.throws(()=>employeeExpensePlan(p,{...d,[field]:[{...d[field][0],active:false}]},digest));assert.throws(()=>employeeExpensePlan(p,{...d,[field]:[...d[field],{...d[field][0],id:'another'}]},digest));}
const noCustomer=packet();noCustomer.row.customer=null;assert.equal(employeeExpensePlan(noCustomer,d,'test').writes.expense_records[0].customer_id,null);
for(const deleted of [false,true])assert.throws(()=>employeeExpensePlan(p,{...d,expense_records:[{...e,...(deleted?{deleted_at:new Date().toISOString()}:{})}]},digest));
assert.throws(()=>employeeExpensePlan(p,{...d,expense_records:[{...e,id:'other',history_source:undefined}]},digest));
const sitePacket=packet();sitePacket.row.site='TEST site';assert.throws(()=>employeeExpensePlan(sitePacket,{...d,sites:[{id:'s',name:'TEST site',customer_id:'other'}]},digest));assert.equal(employeeExpensePlan(sitePacket,{...d,sites:[{id:'s',name:'TEST site',customer_id:'c'}]},digest).writes.expense_records[0].site_id,'s');
for(const value of [null,{enabled:true,channel:'TEST'},{enabled:true,channel:'wrong',employee_expenses_enabled:true},{enabled:false,channel:'TEST',employee_expenses_enabled:true}])assert.throws(()=>employeeExpenseAuthority({...d,meta:[{key:'remote_approved_authority',value}]},'TEST'));
assert.doesNotThrow(()=>employeeExpenseAuthority({...d,meta:[{key:'remote_approved_authority',value:{enabled:true,channel:'TEST',employee_expenses_enabled:true}}]},'TEST'));
assert.equal(plan.writes.meta[0].key,EMPLOYEE_EXPENSE_SOURCE+p.row.source_key);
console.log('employee expense175 PASS: explicit scoped approval; actual amount; unknown VAT; pending employee claim; no cash/bank/cari/work/fuel; exact catalog; duplicates/deleted sources; replay conflicts; no mutation');
