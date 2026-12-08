import assert from 'node:assert/strict';
import {hakedisSpec} from '../js/pdf.js';
const names={customers:{TEST_A:'TEST Cedar Project',TEST_B:'TEST Design Office'},sites:{TEST_SITE:'TEST Building B4'}};
const h=id=>({customer_id:id,date_from:'2026-12-01',date_to:'2026-12-08',items:[{customer_id:id,date:'2026-12-04',work_type:'TEST Work',quantity:1,unit:'Sefer'}]});
const a=hakedisSpec(h('TEST_A'),names,{unpriced:true}),b=hakedisSpec(h('TEST_B'),names,{unpriced:true});
assert.notEqual(a.filename,b.filename,'UNPRICED_FILE_IDENTITY: different customers must not download the same PDF name');
assert.notEqual(a.filename,hakedisSpec(h('TEST_A'),names,{unpriced:true}).filename,'repeat exports need distinct download identities');
assert.match(a.filename,/Cedar_Project/);assert.match(a.filename,/2026-12-01_2026-12-08/);
console.log('unpriced filename164 PASS: customer/period plus unique download identity');
