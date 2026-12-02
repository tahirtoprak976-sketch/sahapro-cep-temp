import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {assistantRequestScope,geminiAgent} from '../js/ai-gemini.js';
const path=new URL('../js/assistant-private-context.js',import.meta.url);
const {assistantPrivacy,relevantAssistantData}=existsSync(path)?await import(path):{assistantPrivacy:()=>({request:x=>x,response:x=>x}),relevantAssistantData:x=>x};
const d={customers:[{id:'TEST_C',name:'Atlas İnşaat',phone:'05321234567',address:'Sentetik Sokak 99'},{id:'TEST_OTHER',name:'Ayrık Yapı'}],vehicles:[{id:'TEST_V',name:'Atlas Vinç',plate:'34 TT 9999'}],sites:[{id:'TEST_S',name:'Yamaç Sahası',customer_id:'TEST_C'}],personnel:[{id:'TEST_P',name:'Deniz Örnek',vehicle_id:'TEST_V'}],aliases:[{id:'TEST_A',alias:'Atlasın yeri',target_id:'TEST_S'}],work_records:[{id:'TEST_W',customer_id:'TEST_C',quantity:2},{id:'TEST_OTHER_W',customer_id:'TEST_OTHER',quantity:100}]};
const before=JSON.stringify(d),privacy=assistantPrivacy(d);
const raw='Atlas İnşaat 34 TT 9999 2 saat çalıştı; 05321234567; TR120000000000000000000000; test@example.invalid';
const body={systemInstruction:{parts:[{text:'Atlas İnşaat'}]},contents:[{role:'user',parts:[{text:raw},{inlineData:{mimeType:'image/jpeg',data:'Atlas İnşaat'}}]},{role:'model',parts:[{thoughtSignature:'Atlas İnşaat opaque',functionCall:{id:'Atlas İnşaat call id',name:'prepare_plan',args:{plan_json:JSON.stringify({quote:raw,unit_price:2500})}}}]}],tools:[{functionDeclarations:[{name:'prepare_plan'}]}]};
const masked=privacy.request(body);
assert.ok(!masked.contents[0].parts[0].text.includes('Atlas İnşaat'),'ASSISTANT_OUTBOUND_PRIVACY_MISSING');
for(const text of ['34 TT 9999','05321234567','TR120000000000000000000000','test@example.invalid'])assert.ok(!masked.contents[0].parts[0].text.includes(text),text);
assert.equal(masked.contents[0].parts[1].inlineData.data,'Atlas İnşaat');assert.equal(masked.contents[1].parts[0].thoughtSignature,'Atlas İnşaat opaque');assert.equal(masked.contents[1].parts[0].functionCall.id,'Atlas İnşaat call id');assert.deepEqual(masked.tools,body.tools);
const restored=privacy.response({candidates:[{content:{parts:[{text:JSON.stringify({quote:masked.contents[0].parts[0].text})},masked.contents[1].parts[0]]}}]}).candidates[0].content.parts;
assert.equal(JSON.parse(restored[0].text).quote,raw);assert.equal(JSON.parse(restored[1].functionCall.args.plan_json).quote,raw);
for(const name of ['ATLAS İNŞAAT','atlas inşaat','Atlas İnşaat']){const v=privacy.request({contents:[{parts:[{text:name}]}]}).contents[0].parts[0].text;assert.notEqual(v,name);assert.equal(privacy.response({candidates:[{content:{parts:[{text:v}]}}]}).candidates[0].content.parts[0].text,name);}
const signed={role:'model',parts:[{thoughtSignature:'opaque-exact',functionCall:{name:'find_records',id:'opaque-id',args:{query:masked.contents[0].parts[0].text,extra:' { \"a\": 1 } '}}}]};
const decodedSigned=privacy.response({candidates:[{content:signed}]}).candidates[0].content;assert.deepEqual(privacy.request({contents:[decodedSigned]}).contents[0],signed,'Provider model content must roundtrip byte-for-byte, not just its signature');
const scoped=relevantAssistantData(d,'Atlasın yeri bugün');assert.deepEqual(scoped.customers.map(c=>c.id),['TEST_C']);assert.equal(scoped.work_records.length,1);assert.equal(relevantAssistantData(d,'').customers.length,0);assert.equal(JSON.stringify(d),before);
const {requestMetrics,requestUsageText}=await import('../js/assistant-request-metrics.js');
const m=requestMetrics();let n=0;const scope=assistantRequestScope({metrics:m,privacy,fetchImpl:async(url,init)=>{const out=JSON.parse(init.body);assert.ok(!out.contents[0].parts[0].text.includes('Atlas İnşaat'));n++;return new Response(JSON.stringify({candidates:[{content:{parts:[{text:out.contents[0].parts[0].text}]}}]}),{status:n===1?503:200});}});
try{await scope.fetchFn('https://example.invalid/models/TEST-model:generateContent',{body:JSON.stringify(body)});const res=await scope.fetchFn('https://example.invalid/models/TEST-model:generateContent',{body:JSON.stringify(body)});assert.equal((await res.json()).candidates[0].content.parts[0].text,raw);await scope.withPurpose('receipt').fetchFn('https://example.invalid/models/TEST-model:generateContent',{body:JSON.stringify(body)});assert.equal(m.snapshot().requests,3);assert.equal(m.snapshot().entries[2].phase,'receipt');assert.equal(m.snapshot().failed,1);assert.ok(m.snapshot().entries.every(e=>e.model==='TEST-model'));assert.ok(!JSON.stringify(m.snapshot()).includes('Atlas'));}finally{scope.dispose();}
const cancelled=requestMetrics(),s2=assistantRequestScope({metrics:cancelled,fetchImpl:async()=>{throw Error('network failure');}});try{await assert.rejects(s2.fetchFn('https://example.invalid/models/TEST:generateContent',{}));assert.equal(cancelled.snapshot().requests,1);assert.equal(cancelled.snapshot().failed,1);s2.abort();await assert.rejects(s2.fetchFn('',{}));assert.equal(cancelled.snapshot().requests,1);}finally{s2.dispose();}
const rounds=requestMetrics();let turn=0;
await geminiAgent([{text:'TEST'}],{key:'TEST',model:'TEST',tools:[{name:'find_records'},{name:'prepare_plan'}],onRound:()=>rounds.round(),fetchFn:async(url,init)=>{const req=JSON.parse(init.body);turn++;if(turn===2){assert.equal(req.contents[1].parts[0].thoughtSignature,'opaque-signature');assert.equal(req.contents[1].parts[0].functionCall.id,'TEST_CALL');}return new Response(JSON.stringify({candidates:[{content:{parts:[turn===1?{thoughtSignature:'opaque-signature',functionCall:{name:'find_records',id:'TEST_CALL',args:{}}}:{functionCall:{name:'prepare_plan',args:{goal:'TEST',plan_json:'{}'}}}]},finishReason:'STOP'}]}));},runTool:async name=>name==='prepare_plan'?{terminal:true,plan:{}}:{records:[]}});
assert.equal(rounds.snapshot().rounds,2);assert.equal(requestMetrics().snapshot().requests,0);assert.match(requestUsageText(m.snapshot(),{TEST:2}),/Google'ın kalan kotası değildir/);
console.log('assistant economy159 PASS: scoped context, reversible text pseudonyms, opaque signature/media, physical HTTP failures/cancel, logical rounds, local zero, no persisted PII');

const {resolvePrivateMediaVehicles}=await import('../js/assistant-private-context.js');
const media={photo_texts:['34 TT 9999 40 litre'],fuel:[{photo:0,liters:40,total:null}],expenses:[]};const mediaBefore=JSON.stringify(media);
assert.equal(resolvePrivateMediaVehicles(media,d,1).fuel[0].vehicle_id,'TEST_V');assert.equal(JSON.stringify(media),mediaBefore);
assert.equal(resolvePrivateMediaVehicles(media,{...d,vehicles:[...d.vehicles,{id:'TEST_DUP',plate:'34TT9999'}]},1),media,'Duplicate plates cannot silently select');
assert.equal(resolvePrivateMediaVehicles({...media,photo_texts:['34 TT 99999']},d,1).fuel[0].vehicle_id,undefined);
assert.equal(resolvePrivateMediaVehicles(media,d,0),media);assert.equal(resolvePrivateMediaVehicles({...media,fuel:[{photo:0,vehicle_id:'TEST_MANUAL'}]},d,1).fuel[0].vehicle_id,'TEST_MANUAL');
assert.equal(resolvePrivateMediaVehicles(media,d,1).fuel[0].total,null);

const {assistantSystem}=await import('../js/assistant-core.js'),{ACTIONS_PROMPT}=await import('../js/assistant-actions.js'),{DEFAULT_RULES}=await import('../js/assistant-rules.js'),{CONVERSATION_SYSTEM}=await import('../js/assistant-conversation.js');
const prompts=assistantSystem(DEFAULT_RULES)+'\n'+ACTIONS_PROMPT+'\n'+CONVERSATION_SYSTEM;
for(const name of ['Muratoğlu','Süleyman Kaya','Muharrem','Leda','Hisar Polat','Ahmet','Gürçelik','Kemer Country'])assert.ok(!prompts.includes(name),'Hardcoded identity in outgoing instructions: '+name);
