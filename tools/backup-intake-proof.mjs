#!/usr/bin/env node
import{randomUUID,randomBytes}from'node:crypto';import{writeFile}from'node:fs/promises';import{sql,sha}from'./lib/central-shadow.mjs';
const out=process.argv[2];if(!out)throw Error('Synthetic SQL path required');const channel=randomUUID(),id=randomUUID(),key=randomBytes(32).toString('base64url'),hash=sha(key),data=Buffer.alloc(262151);for(let i=0;i<data.length;i++)data[i]=i%251;
const call=(action,obj={})=>`public.solo_backup_intake(${sql(id)}::uuid,${sql(hash)},${sql(action)},${sql(JSON.stringify(obj))}::jsonb)`;
const expect=(q,message)=>`do $proof$ declare rejected boolean:=false;begin begin ${q} exception when others then if sqlerrm not like ${sql('%'+message+'%')}then raise;end if;rejected:=true;end;if not rejected then raise exception'TEST missing rejection';end if;end;$proof$;\n`;
let q=`begin;insert into solo_access.devices(channel,token_hash,expires_at)values(${sql(channel)}::uuid,${sql('0'.repeat(64))},now()+interval'1 hour');insert into solo_central.backup_intakes(id,channel,token_hash,expires_at)values(${sql(id)}::uuid,${sql(channel)}::uuid,${sql(hash)},now()+interval'1 hour');\n`;
q+=expect(`perform public.solo_backup_intake(${sql(id)}::uuid,${sql('0'.repeat(64))},'status','{}'::jsonb);`,'Access denied');
q+=expect(`perform ${call('begin',{name:'TEST.exe',bytes:data.length,sha256:sha(data)})};`,'Invalid file');
q+=`select ${call('begin',{name:'TEST-backup152.sahapro',bytes:data.length,sha256:sha(data)})};\n`;
q+=expect(`perform ${call('begin',{name:'TEST-other152.sahapro',bytes:data.length,sha256:sha(data)})};`,'OP_CONFLICT');
q+=expect(`perform ${call('finish')};`,'Incomplete file');
for(let part=0;part<2;part++){const b=data.subarray(part*262144,(part+1)*262144),obj={part,base64:b.toString('base64'),sha256:sha(b)};q+=`select ${call('part',obj)};\n`;if(part===0)q+=`select ${call('part',obj)};\n`;}
q+=`select ${call('finish')};select ${call('finish')};\n`;
q+=`do $proof$ declare r jsonb;begin r:=${call('status')};if r->>'state'<>'complete' or r->>'sha256'<>${sql(sha(data))} or (r->>'bytes')::integer<>${data.length} or jsonb_array_length(r->'parts')<>2 or (select count(*)from solo_central.backup_intake_parts where intake_id=${sql(id)}::uuid)<>2 then raise exception'TEST intake receipt wrong';end if;end;$proof$;\n`;
for(const role of['anon','authenticated'])q+=`set local role ${role};\n`+expect(`perform ${call('status')};`,'permission denied')+expect('perform count(*)from solo_central.backup_intake_parts;','permission denied')+'reset role;\n';
q+=`update solo_central.backup_intakes set created_at=now()-interval'2 hours',expires_at=now()-interval'1 second'where id=${sql(id)}::uuid;\n`+expect(`perform ${call('status')};`,'Access denied');
q+=`rollback;select 'PASS: hashed capability, bounded file, partial finish rejection, chunk replay, complete receipt, role denial and expiry; test rows rolled back' as result,(select count(*)from solo_central.backup_intakes where id=${sql(id)}::uuid)as remaining_test_intakes;\n`;
await writeFile(out,q,{mode:0o600});console.log(JSON.stringify({file:out,bytes:Buffer.byteLength(q),synthetic:true,rollback:true}));
