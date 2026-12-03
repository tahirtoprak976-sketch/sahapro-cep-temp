// Explicit, synthetic-only single-shot model evaluation; never production DB or Save.
import {readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {resolve} from 'node:path';
import {dailyMeasurement,recordedCases} from './measure.mjs';
import {cards,measure} from '../replay.mjs';
import {assistantContext,assistantSchema,assistantSystem} from '../../../js/assistant-core.js';
import {assistantPrivacy,relevantAssistantData} from '../../../js/assistant-private-context.js';
import {requestMetrics} from '../../../js/assistant-request-metrics.js';
import {gatedFetch,assistantRequestScope,geminiJson} from '../../../js/ai-gemini.js';
const args=process.argv.slice(2),arg=k=>args[args.indexOf(k)+1];
if(process.env.CI||!['--live','--consent','--free-tier-confirmed','--synthetic-only'].every(k=>args.includes(k)))throw Error('CI yasak. --live --consent --free-tier-confirmed --synthetic-only gerekir.');
for(const k of ['--model','--budget','--output','--usage-file'])if(!args.includes(k)||!arg(k)||arg(k).startsWith('--'))throw Error('Eksik '+k);
const key=process.env.GEMINI_API_KEY,model=arg('--model'),budget=Number(arg('--budget')),output=resolve(arg('--output')),usagePath=resolve(arg('--usage-file'));
if(!key||!/^[a-z0-9._-]+$/i.test(model)||!Number.isInteger(budget)||budget<1||budget>100||![output,usagePath].every(p=>p.startsWith('/tmp/')))throw Error('Anahtar ortamdan, model listeden; bütçe1–100; rapor ve sayaç /tmp altında olmalı.');
const report={realGemini:true,productionAgentMeasured:false,singleShotOnly:true,local:dailyMeasurement().local,model,responses:{},commands:[],measurement:null,complete:false,limitations:['Synthetic messages only. No business records saved.','Single-shot extraction evaluation; production agent cost is measured separately by the assistant UI.','Incomplete runs cannot report complete quality metrics.']};
let usage,scope,stopped=false;const lock=usagePath+'.lock';mkdirSync(lock);
const stop=()=>{stopped=true;scope?.abort();};process.once('SIGINT',stop);process.once('SIGTERM',stop);
try{
 try{usage=JSON.parse(readFileSync(usagePath));}catch(e){if(e.code!=='ENOENT')throw e;}
 const persist=()=>writeFileSync(output,JSON.stringify(report,null,2)+'\n',{mode:0o600});
 const db={metaTxn:async(_k,fn)=>{const r=fn({gemini_consent:true,gemini_daily_limit:budget,gemini_usage:usage});usage=r.set.gemini_usage;writeFileSync(usagePath,JSON.stringify(usage),{mode:0o600});return r.result;},metaUpdate:async(_k,fn)=>{usage=fn(usage);writeFileSync(usagePath,JSON.stringify(usage),{mode:0o600});}};
 for(const c of recordedCases){
  if(stopped)break;const metrics=requestMetrics(),fixture={...cards,...c.cardsPatch};let attempted=0;
  scope=assistantRequestScope({metrics,privacy:assistantPrivacy(fixture)});
  const fetchOnce=async(url,init)=>{if(attempted++)throw Object.assign(Error('Örnek başına tek istek.'),{code:'SAMPLE_ONCE'});return gatedFetch(db,scope.fetchFn)(url,init);};
  const detail={id:c.id,success:false};
  try{report.responses[c.id]=await geminiJson([{text:JSON.stringify({context:assistantContext(relevantAssistantData(fixture,c.message),'2026-11-02',c.message),message:c.message,syntheticPhotoTexts:c.photoTexts})}],{key,model,system:assistantSystem(),schema:assistantSchema(),fetchFn:fetchOnce});detail.success=true;}catch(e){detail.error=e.code||e.name||'ERROR';stopped=true;}
  finally{detail.usage=metrics.snapshot();report.commands.push(detail);scope.dispose();scope=null;persist();}
  if(!stopped)await new Promise(ok=>setTimeout(ok,6500));
 }
 if(report.commands.length===recordedCases.length&&report.commands.every(x=>x.success)){report.complete=true;report.measurement=measure(recordedCases,report.responses);}
 const counts=report.commands.map(x=>x.usage.requests);report.requestSummary={observedCommands:counts.length,mean:counts.length?counts.reduce((a,b)=>a+b,0)/counts.length:null,worst:counts.length?Math.max(...counts):null};persist();console.log('Canlı sentetik sonuç /tmp raporuna yazıldı; tamamlama: '+report.complete);if(!report.complete)process.exitCode=1;
}finally{scope?.dispose();process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);rmSync(lock,{recursive:true});}
