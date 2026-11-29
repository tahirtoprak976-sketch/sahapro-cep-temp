import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const root=process.argv[2]||resolve('.'),mod=async name=>import(pathToFileURL(resolve(root,'js',name+'.js')));
const C=await mod('assistant-confidence'),R=await mod('assistant-review-core'),F=await mod('assistant-fallback'),G=await mod('ai-gemini');
assert.equal(typeof C.workSelectionReady,'function','REREAD_HOLD_GUARD_MISSING');
const base={customer_id:'TEST_C',vehicle_id:'TEST_V',date:'2026-09-07',work_type:'Makine Çalışması',quantity:2,unit:'Saat'};
assert.equal(C.workSelectionReady(base),true);
for(const flag of ['calendarConflict','dateConflict','dateUnsure','priceUncertain','parentMismatch','sourceNeedsMaterial','driverDup','pasteDup','splitDup','needsApproval'])assert.equal(C.workSelectionReady({...base,[flag]:true}),false,flag);
assert.equal(C.unconfirmedWorkDateConflict({...base,calendarConflict:true}),true);assert.equal(C.unconfirmedWorkDateConflict({...base,fieldConfidence:{date:{conflict:true}}}),true);assert.equal(C.unconfirmedWorkDateConflict(base),false);
const row={kind:'personnel',selected:false,saved:false,disabled:false,missing:[],issues:false,r:{event_type:'Avans',needsApproval:true}};assert.equal(R.reviewTotals([row]).review,1);assert.equal(R.reviewStates([row]).review,1);assert.equal(R.reviewTotals([{...row,selected:true}]).review,R.reviewStates([{...row,selected:true}]).review);
const d={customers:[],vehicles:[],sites:[],personnel:[],work_records:[],price_book:[],aliases:[]};
for(const [text,want]of [['TEST kamyon 50 litre mazot aldı\nTEST kazıcı 80 litre mazot aldı',[50,80]],['TEST kamyon 50 litre mazot aldı\nTEST kazıcı 50 litre mazot aldı',[50,50]]]){const got=F.localCandidates(text,d,'2026-11-29');assert.deepEqual(got.fuel.map(f=>f.liters),want);for(const f of got.fuel){assert(!('unit_price'in f));assert(!('total'in f));}}
const dated=F.localCandidates('[01.11.2026 18:00] TEST Şoför: 50 litre mazot aldı\n[02.11.2026 18:00] TEST Şoför: 80 litre mazot aldı',d,'2026-11-29');assert.deepEqual(dated.fuel.map(f=>f.date),['2026-11-01','2026-11-02']);
const invalid=F.localCandidates('[31.02.2026 18:00] TEST Şoför: 80 litre mazot aldı',d,'2026-11-29');assert.equal(invalid.fuel[0].date,'');assert(invalid.fuel[0].missing.includes('tarih'));
const db=()=>{const values={gemini_key:'TEST_NOT_REAL_KEY',gemini_model:'gemini-test-a',gemini_model_list:['gemini-test-b'],gemini_consent:true,gemini_daily_limit:20};return {values,metaGet:async k=>values[k],metaSet:async(k,v)=>values[k]=v,metaTxn:async(keys,fn)=>{const r=fn(values);Object.assign(values,r.set);return r.result;},metaUpdate:async(k,fn)=>values[k]=fn(values[k])};};
const success=()=>new Response(JSON.stringify({candidates:[{content:{parts:[{text:'{"works":[]}'}]},finishReason:'STOP'}]}),{status:200});
for(const error of [{headers:{'Retry-After':'20'},body:'TEST wait'},{headers:{},body:'Please retry in 19.5s.'},{headers:{},body:'TEST wait',details:[{retryDelay:'12.25s'}]}]){
 const store=db(),delays=[];let calls=0;
 await G.withModelFallback(store,o=>G.geminiJson([{text:'TEST'}],o),{wait:async ms=>delays.push(ms),fetchFn:async()=>++calls===1?new Response(JSON.stringify({error:{message:error.body,details:error.details}}),{status:429,headers:error.headers}):success()});
 assert.equal(calls,2);assert.equal(delays.length,1);assert(delays[0]>=(error.headers['Retry-After']?20000:error.details?12250:19500));assert.equal(Object.values(store.values.gemini_usage.counts).reduce((a,b)=>a+b,0),2);
}
{
 const store=db();let calls=0;await assert.rejects(()=>G.withModelFallback(store,o=>G.geminiJson([{text:'TEST'}],o),{wait:async()=>assert.fail('Long rate wait must not be shortened'),fetchFn:async()=>{calls++;return new Response(JSON.stringify({error:{message:'TEST'}}),{status:429,headers:{'Retry-After':'120'}})}}),e=>e.code==='RATE');assert.equal(calls,1);
}
{
 const store=db();let calls=0;const scope=G.assistantRequestScope({timeoutMs:35,fetchImpl:async()=>{calls++;return new Response(JSON.stringify({error:{message:'retry in 20s'}}),{status:429})}});try{await assert.rejects(()=>G.withAssistantModelFallback(store,o=>G.geminiJson([{text:'TEST'}],o),{scope}),e=>e.code==='ASSISTANT_ABORT');assert.equal(calls,1);}finally{scope.dispose();}
}
console.log('assistant integrity149 PASS: shared reread holds, consistent approval counts, per-line fuel dates/no duplicates, RATE provider delay/budget/long-wait/deadline');
