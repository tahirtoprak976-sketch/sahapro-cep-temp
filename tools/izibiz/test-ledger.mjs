import {applyVerified} from '../../js/izibiz-cari.js';
import {sample,prepare} from '../../js/izibiz-test.js';
import {uninvoicedWorks} from '../../js/invoice-core.js';
import {customerBalances} from '../../js/collect-core.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';

function receipt(kind='EFT'){
 const gross=kind.endsWith('T')?2400000:2940000, withheld=kind.endsWith('T')?80000:0;
 const ea=kind.startsWith('EA');
 return {claim:'test-'+kind,customer:'demo-'+kind,no:(ea?'SAT':'SFT')+'2026000000001',
 uid:'12345678-1234-1234-1234-123456789012',day:'2026-12-25',gross,withheld,payable:gross-withheld,
 state:ea?'120 RAPORLANACAK':'SEND - SUCCEED',xmlVerified:true,pdfVerified:true};
}

for(const kind of ['EF','EA','EFT','EAT'])test(kind+' tek hakediş ve cari',()=>{
 const d=sample(kind),r=receipt(kind);
 const out=applyVerified(d,r.claim,r);
 assert.equal(out.before,r.gross);
 assert.equal(out.after,r.payable);
 assert.equal(out.data.documents.length,1);
 assert.equal(out.data.cari_movements.filter(m=>m.type==='Hakedis').length,1);
 assert.equal(out.data.cari_movements.length,r.withheld?2:1);
 assert.equal(uninvoicedWorks(out.data,{to:'2026-12-25'}).length,0);
 assert.equal(customerBalances(out.data).bal[r.customer],r.payable/100);
 assert.throws(()=>applyVerified(out.data,r.claim,r));
 assert.deepEqual(d,sample(kind));
});
for(const [key,value] of Object.entries({customer:'x',state:'100',gross:1,withheld:0,payable:2,
  uid:'abc',xmlVerified:false,pdfVerified:false,no:'abc'}))test(key+' uyuşmazlığı',()=>{
 const d=sample('EFT');
 assert.throws(()=>applyVerified(d,'test-EFT',{...receipt(),[key]:value}));
 assert.deepEqual(d,sample('EFT'));
});
test('Tahsilat korunur',()=>{
 const d=sample('EFT');
 d.cari_movements.push({type:'Tahsilat',amount:-1000,customer_id:'demo-EFT',ref_id:'paid'});
 const {after,data}=applyVerified(d,'test-EFT',receipt());
 assert.equal(after,2220000);
 assert.equal(data.cari_movements.filter(m=>m.type==='Tahsilat').length,1);
});
for(const tax of [null,{code:'625',rate:'2/10'},{code:'624',rate:'5/10'}])
 test('Yanlış tevkifat '+JSON.stringify(tax),()=>{
 const d=sample('EFT');d.hakedis[0].tevkifat=tax;
 assert.throws(()=>prepare(d,'test-EFT'));
});
import {withholdingKurus} from '../../js/izibiz-test.js';
test('SOLO oranları ve yarım kuruş yuvarlama',()=>{
 for(const [rate,cut] of Object.entries({'Yok':0,'2/10':80000,'4/10':160000,'5/10':200000,'7/10':280000,'9/10':360000}))
  assert.equal(withholdingKurus(400000,rate),cut);
 assert.equal(withholdingKurus(1,'5/10'),1);
 assert.throws(()=>withholdingKurus(5,'11/10'));
 assert.throws(()=>withholdingKurus(-1,'2/10'));
});
