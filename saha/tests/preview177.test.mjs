// Temporary, isolated build proof of the public, versioned Ekip assets.
// The production directory and its release checks are untouched.
import {mkdirSync,cpSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const dest='dist/preview177';
mkdirSync(dest+'/js',{recursive:true});
cpSync('src',dest+'/saha/src',{recursive:true});
cpSync('tests/preview177',dest+'/saha/src',{recursive:true});
for(const f of ['release.mjs','build.mjs','bridge-client.mjs'])cpSync(f,dest+'/saha/'+f);
execFileSync(process.execPath,['release.mjs'],{cwd:dest+'/saha'});
for(const file of ['app.js','sw.js']){
 const s=readFileSync(dest+'/ekip/'+file,'utf8');
 const before=readFileSync('../ekip/'+file,'utf8');
 assert.notEqual(s,before);
 let start=0,end=0;
 while(start<s.length&&s[start]===before[start])start++;
 while(end<s.length-start&&s[s.length-1-end]===before[before.length-1-end])end++;
 const patch=s.slice(start,s.length-end);
 console.log('EkipPatch',file,start,end,patch.length);
 for(let i=0;i<patch.length;i+=2800)console.log('EkipPart',file,i,JSON.stringify(patch.slice(i,i+2800)),'EkipEnd');
}
