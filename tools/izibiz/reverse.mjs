import {readFileSync} from 'node:fs';
import {reverseVerified} from '../../js/izibiz-cari.js';
import {customerBalances} from '../../js/collect-core.js';
import {toKurus} from '../../js/core.js';
const {snapshot,event}=JSON.parse(readFileSync(0,'utf8'));
const data=reverseVerified(snapshot.data,event);
console.log(JSON.stringify({data,before:snapshot.after,after:toKurus(customerBalances(data).bal[event.customer])}));
