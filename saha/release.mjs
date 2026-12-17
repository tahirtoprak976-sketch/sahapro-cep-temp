// Public configuration only. Public key has no membership and cannot redeem a role.
import {mkdir,copyFile,readFile} from 'node:fs/promises';
process.env.FIELD_URL='https://oumoklilsujvjikjvtwu.supabase.co';
process.env.FIELD_PUBLISHABLE_KEY='sb_publishable_3hHpckrNJD1-MytHa9ewOQ_CbGhHwl3';
if(process.argv.includes('--test'))throw Error('Test build cannot be published');
await import('./build.mjs');
await mkdir('../ekip',{recursive:true});
for(const file of ['index.html','app.js','style.css','sw.js','manifest.webmanifest','ekip.svg']){
  const source=await readFile('dist/app/'+file,'utf8');
  // The SDK recognizes the literal prefix sb_secret_ when parsing keys.
  if(/sb_secret_[a-z0-9_-]{16,}|eyJ[a-z0-9_-]{40,}\.|service_role|LOCAL_TEST_ONLY|TEST-only|name="password"/i.test(source))
    throw Error('Unsafe release asset '+file);
  await copyFile('dist/app/'+file,'../ekip/'+file);
}
const {build}=await import('esbuild');
await build({entryPoints:['bridge-client.mjs'],bundle:true,minify:true,format:'esm',supported:{'template-literal':false},
 outfile:'../js/field-client.js',define:{FIELD_URL:JSON.stringify(process.env.FIELD_URL),FIELD_KEY:JSON.stringify(process.env.FIELD_PUBLISHABLE_KEY)}});
