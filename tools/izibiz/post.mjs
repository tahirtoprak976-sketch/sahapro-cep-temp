import {sample} from '../../js/izibiz-test.js';
import {applyVerified} from '../../js/izibiz-cari.js';
import {readFileSync} from 'node:fs';
const {kind,receipt}=JSON.parse(readFileSync(0,'utf8'));
console.log(JSON.stringify(applyVerified(sample(kind),receipt.claim,receipt)));
