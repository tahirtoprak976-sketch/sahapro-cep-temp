import assert from 'node:assert/strict';
import {hakedisSpec} from '../js/pdf.js';
const names={customers:{TEST_A:'TEST Cedar Project',TEST_B:'TEST Design Office'},sites:{TEST_SA:'TEST Building B4',TEST_SB:'TEST Office'}};
const item={work_record_id:'TEST_WORK',customer_id:'TEST_A',site_id:'TEST_SA',date:'2026-12-04',quantity:2,unit:'Sefer',work_type:'TEST Transport',vehicle_name:'TEST Truck'};
const base={customer_id:'TEST_A',site_id:'TEST_SA',date_from:'2026-12-01',date_to:'2026-12-08',items:[item]};
assert.throws(()=>hakedisSpec({...base,customer_id:'TEST_B'},names,{unpriced:true}),{code:'RECONCILIATION_REVIEW'},'UNPRICED_CUSTOMER_SCOPE: a different customer header must not label these jobs');
assert.throws(()=>hakedisSpec({...base,site_id:'TEST_SB'},names,{unpriced:true}),{code:'RECONCILIATION_REVIEW'});
assert.throws(()=>hakedisSpec({...base,date_from:'2026-12-05'},names,{unpriced:true}),{code:'RECONCILIATION_REVIEW'});
console.log('unpriced scope164 PASS: another customer/site/period cannot label the selected jobs');
