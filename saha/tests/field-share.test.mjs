import test from 'node:test';
import assert from 'node:assert/strict';
import {fieldShareText,isFieldShare,assertNotFieldShare} from '../../js/field-whatsapp-share.js';
import {parseWhatsApp} from '../../js/parser.js';
import {analyzeMessage} from '../../js/message-engine.js';
import {assertAssistantSource} from '../../js/assistant-safety.js';
import {parseChat,planDays} from '../../js/wa-bulk-core.js';
const id='00000000-0000-4000-8000-000000000004';
const work={id,day:'2026-12-22',worker:'TEST Personel',vehicle:'TEST 01',unit:'Sefer',quantity:5,state:'pending',
  note:'GİZLİ NOT',cash:{amount:9000},proposal:{customer:'TEST Firma',site:'TEST Şantiye',activity:'Hafriyat'}};
test('Share includes stable source and only actual operational fields',()=>{
 const message=fieldShareText(work,null);
 assert.ok(isFieldShare(message));
 assert.match(message,/5 Sefer/);
 assert.match(message,/EKP-00000000-0000-4000-8000-000000000004/);
 assert.match(message,/TEST Firma/);
 assert.doesNotMatch(message,/GİZLİ NOT|9000/);
 assert.match(fieldShareText({...work,quantity:7},null),/7 Sefer/);
 assert.equal(fieldShareText({...work,state:'correct'},null),'');
 assert.equal(fieldShareText({...work,state:'rejected'},null),'');
 assert.equal(fieldShareText({...work,id:'local'},null),'');
 assert.throws(()=>assertNotFieldShare(message),/tekrar kaydedilemez/);
 assert.throws(()=>assertNotFieldShare('3 sefer\n'+message),/tekrar kaydedilemez/);
 assert.doesNotThrow(()=>assertNotFieldShare('A3 4 sefer'));
});
test('Bulk export keeps other messages and skips repeatedly shared Ekip copies',()=>{
 const shared=fieldShareText(work,null);
 const raw='22.12.2026 17:00 - TEST: '+shared+'\n22.12.2026 17:05 - TEST Diğer: A3 2 sefer\n22.12.2026 17:06 - TEST: '+shared;
 const result=planDays(parseChat(raw));
 assert.equal(result.skippedField,2);
 assert.equal(result.plan.length,1);
 assert.equal(result.plan[0].msgs.length,1);
 assert.match(result.plan[0].text,/A3 2 sefer/);
 assert.doesNotMatch(result.plan[0].text,/SAHAPRO-EKIP-BILGI/);
});
test('Planned task customer is not guessed when site name is ambiguous',()=>{
 const r={...work,proposal:null};
 const t={site:'TEST Ortak',activity:'TEST Nakliye'};
 assert.doesNotMatch(fieldShareText(r,t,{siteChoices:[{label:'A',sites:[t.site]},{label:'B',sites:[t.site]}]}),/Firma:/);
 assert.doesNotMatch(fieldShareText(r,t,{siteChoices:[{label:'A',sites:[t.site]}]}),/Firma:/);
});

test('The legacy parser, smart message engine and assistant source validation block Ekip copies',()=>{
 const text=fieldShareText(work,null);
 assert.deepEqual(parseWhatsApp(text,{}),[]);
 const analysis=analyzeMessage({text}, {});
 assert.equal(analysis.blocking,true);
 assert.deepEqual(analysis.rows,[]);
 assert.equal(analysis.notices[0].type,'field_share');
 assert.throws(()=>assertAssistantSource(text),/tekrar kaydedilemez/);
});
