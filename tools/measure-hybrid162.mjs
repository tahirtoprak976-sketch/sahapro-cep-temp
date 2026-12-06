// TEST-only adapter: reuse the frozen corpus scorer byte-for-byte after its first import.
// Does not alter the oracle, fixture, canned responses or score functions.
import {readFileSync,writeFileSync,unlinkSync}from'node:fs';import{fileURLToPath}from'node:url';import{createHash}from'node:crypto';
const source=new URL('../tests/assistant-gold/real-messages/measure.mjs',import.meta.url),text=readFileSync(source,'utf8');
const first="import {offlinePlan} from '../../../js/offline-whatsapp.js';";
if(!text.startsWith(first))throw Error('Scorer import changed; review the test adapter.');
const adapter="import {prepareHybrid,completeHybrid} from '../../../js/assistant-hybrid.js';\nconst offlinePlan=(text,opts)=>completeHybrid(prepareHybrid(text,opts));";
const temp=new URL('.hybrid162-'+process.pid+'.mjs',source);
try{
 writeFileSync(temp,adapter+text.slice(first.length));
 const {measureReal}=await import(temp.href),report=measureReal({mode:'offline-review',batch:true});
 report.mode='local-first-hybrid-no-model';report.proposalOrigin={origin:'executed prepareHybrid/completeHybrid with the identical scorer body',realGemini:false,oracleUsed:false};
 report.scorerBodySHA256=createHash('sha256').update(text.slice(first.length)).digest('hex');
 const at=process.argv.indexOf('--report');if(at>=0)writeFileSync(process.argv[at+1],JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({mode:report.mode,totals:report.totals,scorerBodySHA256:report.scorerBodySHA256},null,2));
}finally{unlinkSync(temp);}
