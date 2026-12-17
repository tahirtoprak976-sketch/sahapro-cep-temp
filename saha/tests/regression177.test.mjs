// Standalone core checks with full diagnostics on the temporary QA branch.
import {spawnSync} from 'node:child_process';
import {readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const env={...process.env,TZ:'Europe/Istanbul'};
delete env.NODE_TEST_CONTEXT;
const tests=readdirSync('../tests').filter(f=>f.endsWith('.test.mjs')).map(f=>'tests/'+f);
const r=spawnSync(process.execPath,['--test','--test-concurrency=2',...tests],{env,cwd:'..',encoding:'utf8',maxBuffer:16000000});
console.log('SOLO suite',r.stdout.slice(-350));
if(r.status!==0){
  console.log(r.stderr.slice(-1000));
  for(const m of r.stdout.matchAll(/✖ tests\//g))console.log(r.stdout.slice(Math.max(0,m.index-1300),m.index+700));
}
assert.equal(r.status,0);
