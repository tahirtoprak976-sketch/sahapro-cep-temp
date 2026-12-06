import assert from 'node:assert/strict';
import {fuelStatementText} from '../js/assistant-rules.js';
const d={customers:[{id:'TEST_C',name:'TEST customer'}],work_records:[{id:'TEST_W',customer_id:'TEST_C',date:'2026-12-01',unit:'Sefer',quantity:9,customer_fuel_allowance_l:675}],fuel_records:[{id:'TEST_F',customer_id:'TEST_C',date:'2026-12-02',fuel_source:'Müşteri Verdi',liters:525}]};
const text=fuelStatementText(d,'TEST_C',{from:'2026-12-01',to:'2026-12-01',today:'2026-12-03'});
assert.match(text,/Kalan: 675 L/,'FILTERED_FUEL_STATEMENT_CLOSING: first-day statement must not deduct the next-day receipt');
console.log('fuel statement regression162 PASS: historical first-day closing remains675L after later525L receipt');
