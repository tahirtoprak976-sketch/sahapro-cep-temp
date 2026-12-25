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
import {reverseVerified} from '../../js/izibiz-cari.js';
function reversal(kind='EFT'){
 const r=receipt(kind);
 const source=applyVerified(sample(kind),r.claim,r).data;
 const event={type:'RETURN',id:'99887766-1234-1234-1234-123456789012',no:'SFT2026000000009',
   state:'RETURN_VERIFIED',customer:r.customer,original:r.uid,originalNo:r.no,
   payable:r.payable,invoiceType:r.withheld?'TEVKIFATIADE':'IADE',day:r.day};
 return {source,event};
}
for(const kind of ['EF','EFT'])test(kind+' tam iade tekrarında yalnız bir ters hareket',()=>{
 const {source,event}=reversal(kind);
 const d=reverseVerified(source,event);
 assert.equal(customerBalances(d).bal[event.customer],0);
 assert.deepEqual(reverseVerified(d,event),d);
 assert.equal(d.documents.length,2);
 assert.throws(()=>reverseVerified(d,{...event,id:'different'}));
 assert.equal(uninvoicedWorks(d,{to:event.day}).length,0);
});
for(const kind of ['EAT','EFT','EF'])test(kind+' iptal onayı ve hakediş korunması',()=>{
 const {source,event}=reversal(kind);
 const pending={...event,type:'CANCEL',state:'PENDING'};
 assert.throws(()=>reverseVerified(source,pending));
 const cancel={...pending,state:kind==='EAT'?'ARCHIVE_CONFIRMED':'EXTERNAL_CONFIRMED'};
 const d=reverseVerified(source,cancel);
 assert.equal(customerBalances(d).bal[event.customer],receipt(kind).gross/100);
 assert.equal(d.documents.length,1);
 assert.throws(()=>reverseVerified(d,event));
 assert.deepEqual(reverseVerified(d,cancel),d);
});
for(const [k,v] of Object.entries({payable:1,customer:'other',originalNo:'wrong',original:'wrong',state:'PENDING',invoiceType:'IADE'}))
 test('İade uyuşmazlığı '+k,()=>{
 const {source,event}=reversal();
 assert.throws(()=>reverseVerified(source,{...event,[k]:v}));
 assert.equal(customerBalances(source).bal[event.customer],23200);
});
