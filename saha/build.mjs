import {build} from 'esbuild';
import {mkdir,copyFile,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const test=process.argv.includes('--test');
const url=test?'http://127.0.0.1:3172':process.env.FIELD_URL;
const key=test?'sb_publishable_LOCAL_TEST_ONLY':process.env.FIELD_PUBLISHABLE_KEY;
if(!test && (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)||!/^sb_publishable_[\w-]{20,}$/.test(key)))
 throw Error('FIELD_URL ve yalnızca yayınlanabilir FIELD_PUBLISHABLE_KEY gerekli');
const dir=test?'dist/test':'dist/app';
await mkdir(dir,{recursive:true});
await build({entryPoints:['src/app.js'],bundle:true,minify:true,format:'esm',supported:{'template-literal':false},outfile:dir+'/app.js',
 define:{FIELD_TEST:String(test),FIELD_URL:JSON.stringify(url),FIELD_KEY:JSON.stringify(key)}});
const files=['style.css','manifest.webmanifest','ekip.svg'];
for(const name of files)await copyFile('src/'+name,dir+'/'+name);
let html=(await readFile('src/index.html','utf8')).replace('NETWORK',url+' '+url.replace(/^http/,'ws'));
if(!test)html=html.replace(/<div id="testEntry" hidden>[\s\S]*?<\/div>/,'');
await writeFile(dir+'/index.html',html);
const hash=createHash('sha256');
for(const path of ['app.js',...files,'index.html','../../src/sw.js'])hash.update(await readFile(dir+'/'+path));
await writeFile(dir+'/sw.js',(await readFile('src/sw.js','utf8')).replace('VERSION',hash.digest('hex').slice(0,16)));
