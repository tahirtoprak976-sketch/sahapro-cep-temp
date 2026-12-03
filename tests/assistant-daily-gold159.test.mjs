import assert from 'node:assert/strict';
import {dailyMeasurement} from './assistant-gold/daily/measure.mjs';
const r=dailyMeasurement();assert.equal(r.commands,40);assert.equal(r.local.passed,20);assert.equal(r.recordedPlanValidation.messages,20);assert.equal(r.recordedPlanValidation.silentWrong,0);assert.equal(r.recordedPlanValidation.moneyGuesses,0);assert.equal(r.recordedPlanValidation.mandatoryChecked,0);
console.log(JSON.stringify(r,null,2));
