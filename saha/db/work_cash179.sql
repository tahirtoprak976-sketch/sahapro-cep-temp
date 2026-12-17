-- After customers177. Only new notices can reference a report. No historical backfill.
begin;
alter table solo_field.cash_notice
  add column report_id uuid references solo_field.report(id) unique,
  add column custody text,
  add constraint cash_origin check (
    (report_id is null and custody is null) or
    (report_id is not null and custody is not null and custody in ('worker','reported'))
  );

alter table solo_field.report drop constraint report_unit_check,
  add constraint report_unit_check check(unit in ('Sefer','Saat','Ton','Yevmiye','Adet','m³'));
alter table solo_field.assignment drop constraint assignment_unit_check,
  add constraint assignment_unit_check check(unit in ('Sefer','Saat','Ton','Yevmiye','Adet','m³'));

-- Retain the installed business rules and grants. Abort on a changed upstream validator.
do $migration$
declare
  signature regprocedure;
  code text;
  units text := '(''Sefer'',''Saat'',''Ton'',''Yevmiye'')';
  whole text := 'unit=''Sefer''';
begin
  foreach signature in array array['solo_field.run(jsonb)'::regprocedure,
    'solo_field.manage(solo_field.access,jsonb)'::regprocedure,
    'solo_field.requests(solo_field.access,jsonb)'::regprocedure] loop
    code:=pg_get_functiondef(signature);
    if signature='solo_field.requests(solo_field.access,jsonb)'::regprocedure then
      if strpos(code,'job.'||whole)=0 then raise exception 'Unexpected slip rules'; end if;
      code:=replace(code,'job.'||whole,'job.unit in (''Sefer'',''Adet'')');
    else
      if strpos(code,units)=0 then raise exception 'Unexpected units'; end if;
      code:=replace(code,units,'(''Sefer'',''Saat'',''Ton'',''Yevmiye'',''Adet'',''m³'')');
      if signature='solo_field.run(jsonb)'::regprocedure then
        if strpos(code,'cmd->>''unit''=''Sefer''')=0 then raise exception 'Unexpected quantities'; end if;
        code:=replace(code,'cmd->>''unit''=''Sefer''','cmd->>''unit'' in (''Sefer'',''Adet'')');
      end if;
    end if;
    execute code;
  end loop;
end $migration$;

alter function solo_field.gateway(jsonb) rename to gateway177;
revoke all on function solo_field.gateway177(jsonb) from public,anon,authenticated;
create function solo_field.gateway(cmd jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  receipt jsonb := cmd->'cash';
  job jsonb;
  notice jsonb;
  k uuid;
  replay boolean;
  who uuid:=auth.uid();
begin
  if not (cmd ? 'cash') then
    return solo_field.gateway177(cmd);
  end if;
  if cmd->>'op' is distinct from 'submit' or cmd->'rev' is distinct from '0'::jsonb
    or cmd ? 'report' or octet_length(cmd::text)>4096 or jsonb_typeof(receipt) is distinct from 'object'
    or receipt-array['payer','kurus','received','custody']<>'{}'::jsonb
    or coalesce(receipt->>'custody','') not in ('worker','reported')
    or (cmd ? 'proposal' and receipt->>'payer' is distinct from cmd#>>'{proposal,customer}')
    or cmd->>'request' is null then raise exception 'FIELD_CASH'; end if;

  -- One transaction. Both nested commands repeat membership, role, device and replay checks.
  k:=(cmd->>'request')::uuid;
  perform pg_advisory_xact_lock(hashtextextended(k::text,0));
  replay:=exists(select from solo_field.event where request_id=k and actor=who);
  job:=solo_field.gateway177(cmd-'cash');
  if replay then
    if not exists(select from solo_field.cash_notice where id=k and report_id=(job->>'id')::uuid
      and custody=receipt->>'custody') then raise exception 'FIELD_CONFLICT'; end if;
  elsif exists(select from solo_field.cash_event where request_id=k) then
    raise exception 'FIELD_CONFLICT';
  end if;
  notice:=solo_field.gateway177((receipt-'custody')||jsonb_build_object(
    'op','cash_submit','request',k,'day',job->>'day'));
  if not replay then
    update solo_field.cash_notice set report_id=(job->>'id')::uuid,custody=receipt->>'custody'
      where id=k and report_id is null;
    if not found then raise exception 'FIELD_CONFLICT'; end if;
    update solo_field.cash_event set snapshot=snapshot||jsonb_build_object('report_id',job->'id','custody',receipt->'custody')
      where request_id=k;
  end if;
  return job||jsonb_build_object('cash_id',notice->'id');
end $$;

-- An older SOLO client cannot post a linked payment as an unlinked receipt.
alter function solo_field.bridge(jsonb) rename to bridge173;
revoke all on function solo_field.bridge173(jsonb) from public,anon,authenticated;
create function solo_field.bridge(cmd jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  result jsonb;
  job_id uuid;
begin
  if cmd->>'kind'='cash' and cmd->>'op'='reserve' then
    result:=solo_field.bridge173(cmd-'report');
    select report_id into job_id from solo_field.cash_notice where id=(cmd->>'source')::uuid;
    if job_id::text is distinct from cmd->>'report' or
      (job_id is not null and not exists(select from solo_field.transfer
        where kind='work' and source_id=job_id and finished_at is not null))
      then raise exception 'FIELD_WORK_REQUIRED'; end if;
    return result;
  end if;
  return solo_field.bridge173(cmd);
end $$;
revoke all on function solo_field.gateway(jsonb),solo_field.bridge(jsonb) from public,anon;
grant execute on function solo_field.gateway(jsonb),solo_field.bridge(jsonb) to authenticated;
create or replace function public.solo_field_command(cmd jsonb) returns jsonb language sql security invoker
  set search_path='' as $$ select solo_field.gateway(cmd); $$;
create or replace function public.solo_field_bridge(cmd jsonb) returns jsonb language sql security invoker
  set search_path='' as $$ select solo_field.bridge(cmd); $$;
commit;
