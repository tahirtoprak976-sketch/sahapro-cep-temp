#!/usr/bin/env node
// All source backups, passwords, SQL payloads and readback files remain outside the repository.
import{readFile,writeFile,mkdir,realpath,stat}from'node:fs/promises';
import{resolve,relative,isAbsolute,sep}from'node:path';
import{fileURLToPath}from'node:url';
import{decodeBackup,MAX_BACKUP_FILE}from'../js/backup-crypt.js';
import{prepareShadow,importStatements,verifyReadback,sha}from'./lib/central-shadow.mjs';
try{
 const args=process.argv.slice(2),options={backups:[]};
 while(args.length){const k=args.shift();if(!['--backup','--out-dir','--channel','--password-file','--readback'].includes(k)||!args[0]||k!=='--backup'&&Object.hasOwn(options,k))throw Error('Geçersiz seçenek');const v=args.shift();if(k==='--backup')options.backups.push(v);else options[k]=v;}
 if(!options.backups.length||!options['--out-dir']||!options['--channel'])throw Error('--backup (bütün parçalar), özel --out-dir ve --channel gerekli');
 const out=resolve(options['--out-dir']);await mkdir(out,{recursive:true,mode:0o700});
 const repo=await realpath(fileURLToPath(new URL('..',import.meta.url))),actual=await realpath(out),within=relative(repo,actual);
 if(!isAbsolute(within)&&within!=='..'&&!within.startsWith('..'+sep))throw Error('Gerçek iş verisi veya SQL repo içine yazılamaz');
 const password=options['--password-file']?(await readFile(options['--password-file'],'utf8')).replace(/\r?\n$/,''):null;
 const parts=[],sourceFiles=[];
 for(const name of options.backups){const path=await realpath(resolve(name));if((await stat(path)).size>MAX_BACKUP_FILE)throw Error('Yedek dosyası sınırı aşıyor');const bytes=await readFile(path);sourceFiles.push({sha256:sha(bytes),bytes:bytes.length});parts.push(await decodeBackup(bytes,()=>password));}
 const p=prepareShadow(parts,{channel:options['--channel'],sourceFiles});
 if(options['--readback']){
  const result=verifyReadback(p,JSON.parse(await readFile(options['--readback'],'utf8')));await writeFile(resolve(out,'readback-verification.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify(result));
 }else{
  const statements=[];for(const item of importStatements(p)){await writeFile(resolve(out,item.name),item.sql,{flag:'wx',mode:0o600});statements.push(item.name);}
  await writeFile(resolve(out,'manifest.json'),JSON.stringify(p.manifest,null,2)+'\n',{flag:'wx',mode:0o600});
  await writeFile(resolve(out,'preparation.json'),JSON.stringify({id:p.manifest.id,manifest_sha256:p.manifestHash,statements,source_backup_sha256:sourceFiles,status:'prepared_not_imported',primary_ready:false},null,2)+'\n',{flag:'wx',mode:0o600});
  console.log(JSON.stringify({id:p.manifest.id,records:p.records.length,files:p.manifest.file_count,file_bytes:p.manifest.file_bytes,sql_statements:statements.length,status:'prepared_not_imported',primary_ready:false}));
 }
}catch(e){console.error('Merkezi okuma kopyası: '+e.message);process.exitCode=1;}
