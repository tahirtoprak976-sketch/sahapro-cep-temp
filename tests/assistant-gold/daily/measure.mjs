import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {routeCommand} from '../../../js/command-router.js';
import {cases,measure,gate} from '../replay.mjs';
export const daily=JSON.parse(readFileSync(new URL('./cases.json',import.meta.url)));
export const dailyFixture=()=>({customers:[{id:'TEST_C',name:'Atlas İnşaat'},{id:'TEST_C2',name:'Atlas Yapı'}],vehicles:[{id:'TEST_V',name:'Sentetik Vinç',plate:'34 TT 9999'}],work_records:[{id:'TEST_W',date:'2026-11-02',vehicle_id:'TEST_V',customer_id:'TEST_C',quantity:2,unit:'Saat',work_type:'Kazı'}]});
export const recordedCases=daily.recordedPlanCases.map(id=>{const c=cases.find(x=>x.id===id);assert.ok(c,'Missing daily oracle '+id);return c;});
export function dailyMeasurement(){
 const fixture=dailyFixture(),before=JSON.stringify(fixture),details=[];
 for(const c of daily.local){const actual=routeCommand(c.message,fixture,'2026-11-02');assert.equal(actual?.kind,c.kind,c.id);if(c.hash)assert.equal(actual.hash,c.hash,c.id);if(c.question){assert.ok(actual.label.includes(c.question),c.id);assert.equal(actual.items.length,c.choices,c.id);}for(const text of c.answerIncludes||[])assert.ok(actual.text.includes(text),c.id);assert.equal(JSON.stringify(fixture),before,'No record mutation');details.push({id:c.id,kind:c.kind,requests:0,passed:true});}
 const recorded=measure(recordedCases);assert.ok(gate(recorded),JSON.stringify(recorded));
 return {realGemini:false,commands:details.length+recordedCases.length,local:{passed:details.length,requests:0,details},recordedPlanValidation:recorded,limitations:['Local routes and deterministic recorded-plan validators are measured separately.','Recorded plans do not measure actual Gemini understanding, average production request cost or live quotas.','Office entries in this first set verify handoff, not creation of claims, quotes or bank movements.']};
}
