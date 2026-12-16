// Public configuration only. Public key has no membership and cannot redeem a role.
import {mkdir,copyFile} from 'node:fs/promises';
process.env.FIELD_URL='https://oumoklilsujvjikjvtwu.supabase.co';
process.env.FIELD_PUBLISHABLE_KEY='sb_publishable_3hHpckrNJD1-MytHa9ewOQ_CbGhHwl3';
if(process.argv.includes('--test'))throw Error('Test build cannot be published');
await import('./build.mjs');
await mkdir('../ekip',{recursive:true});
for(const file of ['index.html','app.js','style.css','sw.js','manifest.webmanifest','ekip.svg']){
  await copyFile('dist/app/'+file,'../ekip/'+file);
}
