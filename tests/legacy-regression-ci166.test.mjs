import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
test('legacy CI runner checks every case, numeric sim seed, printed failure, exception and timeout',()=>{
 const root=fileURLToPath(new URL('../',import.meta.url));
 const result=spawnSync('python3',['tests/legacy-regression-runner166.py'],{cwd:root,encoding:'utf8'});
 assert.ifError(result.error);
 assert.equal(result.status,0,result.stdout+'\n'+result.stderr);
 assert.match(result.stderr,/Ran 4 tests/);
});
