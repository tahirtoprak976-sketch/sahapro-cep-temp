import{test}from'node:test';import assert from'node:assert/strict';import{spawnSync}from'node:child_process';import{fileURLToPath}from'node:url';
test('legacy browser runtime honors configured binary, rejects missing binary and preserves media flags',()=>{
 const r=spawnSync('python3',['tests/legacy-browser-runtime167.py'],{cwd:fileURLToPath(new URL('../',import.meta.url)),encoding:'utf8'});
 assert.ifError(r.error);assert.equal(r.status,0,r.stdout+'\n'+r.stderr);assert.match(r.stderr,/Ran 4 tests/);
});
