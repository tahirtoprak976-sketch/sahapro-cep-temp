import test from 'node:test';
import assert from 'node:assert/strict';
import {whatsappSourceBlocks} from '../js/whatsapp-source-blocks.js';
import {FIELD_STATE,validateField,confidenceQuestionFields,fieldPresent} from '../js/assistant-field-validation.js';
test('source ranges refer to the original input and IDs are distinct',()=>{
 const raw='[04/11/2026 18:00] TEST Sender: İş 😀  \r\nDevam\r\n04.11.2026 18:01 - TEST Other: İş 2';
 const b=whatsappSourceBlocks(raw,'2026-11-04');assert.equal(b.length,2);assert.notEqual(b[0].id,b[1].id);
 for(const block of b)for(const line of block.lines)assert.equal(raw.slice(line.start,line.end),line.text);
 assert.equal(b[1].sender,'TEST Other');assert.equal(b[1].date,'2026-11-04');
});
test('invalid header is kept as a boundary, never changed to today',()=>{
 const b=whatsappSourceBlocks('[31/02/2026 18:00] TEST Sender: İş','2026-11-04');assert.equal(b.length,1);assert.equal(b[0].date,null);
});
test('field states distinguish evidence, conflict, review and optional values',()=>{
 assert.equal(validateField({quantity:2,fieldConfidence:{quantity:{value:2,level:'CIKARIM'}}},'quantity',{required:true}).state,FIELD_STATE.INFERRED);
 assert.equal(validateField({date:'2026-11-04',dateConflict:true},'date',{required:true}).state,FIELD_STATE.CONFLICT);
 assert.equal(validateField({vehicle_id:'TEST-v',vehicleGuess:true},'vehicle_id',{required:true}).state,FIELD_STATE.REVIEW);
 assert.equal(validateField({},'description').state,FIELD_STATE.OPTIONAL);
 assert.equal(validateField({},'quantity',{required:true}).state,FIELD_STATE.UNKNOWN);
 for(const v of [null,NaN,Infinity,-1,''])assert.equal(fieldPresent('quantity',v),false);
});
test('unknown populated optional fields cannot hide review questions',()=>{
 const q=confidenceQuestionFields({kind:'work',fields:{unit_price:3000},r:{unit_price:3000,fieldConfidence:{unit_price:{value:null,level:'BILINMIYOR'}}}},[],{});
 assert(q.has('unit_price'));
});
