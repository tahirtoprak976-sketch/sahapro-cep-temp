import {PGlite} from '@electric-sql/pglite';
import {prepare} from "../provision.mjs";
import roster from "./roster.json" with {type:"json"};
import {readFile} from 'node:fs/promises';

const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
export const [owner,driver,other,stranger,task,second]=[1,2,3,4,5,6].map(id);
export const feed={op:'feed'};
export async function fixture(){
  const db=await PGlite.create();
  await db.exec(`
    create role service_role; create role anon; create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id));
    create function auth.uid() returns uuid language sql as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to authenticated;
    create publication supabase_realtime;
    insert into auth.users values ('${owner}'),('${driver}'),('${other}'),('${stranger}');
  `);
  await db.exec(await readFile(new URL('../db/pilot.sql',import.meta.url),'utf8'));
  const plan=structuredClone(roster);
  const [dates]=(await db.query("select (current_date-7)::text as starts, (current_date+7)::text as ends")).rows;
  plan.tasks.forEach(t=>Object.assign(t,dates));
  await db.exec(prepare(plan));
  await db.exec(await readFile(new URL('../db/team.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../db/requests.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../db/bridge.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../db/operations175.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../db/sites176.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../db/customers177.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../db/work_cash179.sql',import.meta.url),'utf8'));
  const as=(uid,sql,args=[],role='authenticated')=>db.transaction(async tx=>{
    await tx.exec('set local role '+role);
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[uid]);
    return (await tx.query(sql,args)).rows;
  });
  const command=async (uid,cmd)=>(await as(uid,'select public.solo_field_command($1::jsonb) as result',[JSON.stringify(cmd)]))[0].result;
  return {db,as,command};
}
