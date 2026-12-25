import {rates} from '../../js/izibiz-rates.js';
import {prepare,sample} from '../../js/izibiz-test.js';
import {applyVerified} from '../../js/izibiz-cari.js';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
const all={};
for (const channel of ['EF','EA'])for(const [code,{n}] of Object.entries(rates)){
  const kind=channel+code, source=sample(kind), key='test-'+kind;
  const doc=prepare(source,key);
  const r={claim:key,customer:'demo-'+kind,no:(channel==='EA'?'SAT':'SFT')+'2026000000'+code,
    day:'2026-12-25',uid:randomUUID(),gross:doc.total,withheld:doc.tax.withheld,payable:doc.tax.payable,
    xmlVerified:true,pdfVerified:true,state:channel==='EA'?'120 RAPORLANACAK':'SEND - SUCCEED'};
  assert.equal(applyVerified(source,key,r).after,2400000-40000*n);
  assert.equal(r.withheld,40000*n);
  all[kind]=doc;
  source.hakedis[0].tevkifat.rate='0/10';
  assert.throws(()=>prepare(source,key));
}
assert.equal(Object.keys(all).length,104);
console.log(JSON.stringify(all));
