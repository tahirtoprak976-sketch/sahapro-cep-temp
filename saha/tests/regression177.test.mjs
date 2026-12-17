import {execFileSync} from 'node:child_process';
import {readdirSync} from 'node:fs';
const env={...process.env};
delete env.NODE_TEST_CONTEXT;
const tests=readdirSync('../tests').filter(f=>f.endsWith('.test.mjs')).map(f=>'tests/'+f);
const out=execFileSync(process.execPath,['--test','--test-concurrency=3',...tests],{env,cwd:'..',encoding:'utf8',maxBuffer:16000000});
console.log('SOLO suite',out.slice(-245));
