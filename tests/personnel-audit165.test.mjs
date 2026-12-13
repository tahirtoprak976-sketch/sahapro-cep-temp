import assert from 'node:assert/strict';
import {legalCalendar} from '../js/personnel-legal/calendar.js';
import {chargeableLeaveDays} from '../js/personnel-legal/core.js';
import {validateVaultLinks} from '../js/personnel-legal/restore.js';
import {payrollFor} from '../js/payroll-core.js';
import {leaveDocument} from '../js/personnel-legal/document.js';
const count=(a,b)=>chargeableLeaveDays(a,b,{calendar:legalCalendar,halfDayPolicy:'fraction'}).days;
assert.equal(count('2026-12-30','2027-01-04'),4);
assert.equal(count('2027-03-08','2027-03-12'),1.5);
assert.equal(count('2027-05-15','2027-05-20'),1.5);
assert.throws(()=>count('2027-12-31','2028-01-01'),e=>e.code==='CALENDAR');
const person={name:'TEST',id:'P',pay_type:'Yevmiye',daily_wage:1500,vehicle_id:'V',identity_number:'TEST-PRIVATE-ID'};
const job={id:'W',date:'2026-08-03',quantity:1,unit:'Saat',vehicle_id:'V'};
const per='2026-08';
const calc=d=>payrollFor({work_records:[job],...d},person,per,{today:'2026-08-04'});
assert.ok(calc({}).hold);
assert.equal(calc({}).base,0);
assert.equal(calc({personnel_events:[{personnel_id:'P',date:job.date,event_type:'Yarım Gün'}]}).base,750);
const field={personnel_id:'P',date:job.date,event_type:'Avans',amount:500};
const pay={personnel_id:'P',date:job.date,period:per,kind:'Avans',amount:500,method:'Banka',id:'A',bank_movement_id:'M',bank_account_id:'B'};
assert.ok(calc({personnel_events:[field],payroll_entries:[pay]}).advanceConflict);
const doc={id:'R',personnel_vault:true,owner_id:'P',linked:{store:'payroll_entries',id:'A'},category:'Banka dekontu'};
const move={id:'M',source_id:'A',bank_account_id:'B',direction:'OUT',source_store:'payroll_entries',amount:500,date:job.date};
const data={documents:[doc],payroll_entries:[pay],bank_movements:[move],bank_accounts:[{id:'B'}]};
validateVaultLinks(data);
for(const delta of [{payroll_entries:[]},{payroll_entries:[{...pay,personnel_id:'TEST-OTHER'}]},
 {bank_movements:[{...move,direction:'IN'}]},{bank_movements:[{...move,amount:600}]},
 {bank_accounts:[]},{bank_movements:[]},{documents:[doc,{...doc,id:'OTHER'}]}])
 assert.throws(()=>validateVaultLinks({...data,...delta}),e=>e.code==='RESTORE_VAULT');
assert.ok(!JSON.stringify(leaveDocument({id:'TEST',izinTuru:'ucretsiz'},person)).includes(person.identity_number));
console.log('PASS 165 calendar, wages, privacy, restore');
