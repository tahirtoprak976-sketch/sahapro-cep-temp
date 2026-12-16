-- Apply once in a dedicated SOLO pilot, after Auth and the Realtime publication are enabled.
-- Fail closed on existing objects. This file is deliberately outside production migrations.
begin;
create schema solo_field;
revoke all on schema solo_field from public, anon, authenticated;
grant usage on schema solo_field to authenticated;

-- Permission bindings only. Personnel, fleet and sites remain authoritative in SOLO.
create table solo_field.access (
  uid uuid primary key references auth.users(id),
  personnel_id text unique check(length(btrim(personnel_id)) between 1 and 100),
  enabled boolean not null default true,
  is_manager boolean not null default false,
  check(is_manager = (personnel_id is null))
);
create table solo_field.assignment (
  id uuid primary key default gen_random_uuid(),
  personnel_id text not null references solo_field.access(personnel_id),
  vehicle_id text not null, site_id text not null,
  vehicle text not null, site text not null, worker text not null,
  activity text not null, unit text not null check(unit in ('Sefer','Saat','Ton','Yevmiye')),
  starts date not null, ends date not null, enabled boolean not null default true,
  check(starts<=ends),
  check(length(btrim(vehicle_id))>0 and length(btrim(site_id))>0)
);
create index on solo_field.assignment(personnel_id,ends);
-- A pilot report is one daily total for one assignment, never a payroll or work entry.
create table solo_field.report (
  id uuid primary key, task uuid not null references solo_field.assignment(id),
  day date not null, quantity numeric not null check(quantity>0 and quantity<=99999),
  note text not null, feedback text not null, revision integer not null,
  state text not null check(state in ('pending','correct','accepted','rejected')),
  updated_at timestamptz not null default now(),
  unique(task,day)
);
create table solo_field.event (
  request_id uuid primary key, actor uuid not null references solo_field.access(uid),
  report_id uuid not null references solo_field.report(id),
  payload jsonb not null, snapshot jsonb not null, at timestamptz not null default now()
);
create index on solo_field.event(report_id,at);
create index on solo_field.event(actor);
alter table solo_field.access enable row level security;
alter table solo_field.assignment enable row level security;
alter table solo_field.report enable row level security;
alter table solo_field.event enable row level security;
revoke all on all tables in schema solo_field from public, anon, authenticated;

-- Send only a refresh hint. No employee names, assignments, notes or amounts on the wire.
create table public.solo_field_signal (
  recipient uuid primary key, seq bigint not null
);
alter table public.solo_field_signal enable row level security;
revoke all on public.solo_field_signal from public, anon, authenticated;
grant select on public.solo_field_signal to authenticated;
create policy own_hint on public.solo_field_signal for select to authenticated
 using (recipient=(select auth.uid()));
alter publication supabase_realtime add table public.solo_field_signal;

create function solo_field.run(cmd jsonb) returns jsonb language plpgsql
 security definer set search_path='' as $$
declare
  me solo_field.access;
  a solo_field.assignment;
  r solo_field.report;
  prior solo_field.event;
  op text := cmd->>'op';
  k uuid;
  q numeric;
  d date;
  msg text;
  today date := (now() at time zone 'Europe/Istanbul')::date;
begin
  select * into me from solo_field.access where uid=auth.uid() and enabled for share;
  if not found then raise exception 'FIELD_ACCESS' using errcode='42501'; end if;
  if jsonb_typeof(cmd) is distinct from 'object' or octet_length(cmd::text)>4096 then
    raise exception 'FIELD_INVALID';
  end if;
  if cmd='{"op":"feed"}'::jsonb then
    return jsonb_build_object('manager',me.is_manager,'today',today,
      'tasks',coalesce((select jsonb_agg(jsonb_build_object(
        'id',t.id,'site',t.site,'vehicle',t.vehicle,'activity',t.activity,
        'worker',t.worker,'unit',t.unit,'starts',t.starts,'ends',t.ends)
        order by t.worker,t.site,t.id)
        from solo_field.assignment t where t.enabled and (me.is_manager or t.personnel_id=me.personnel_id)), '[]'::jsonb),
      'reports',coalesce((select jsonb_agg(to_jsonb(x) order by x.updated_at desc,x.id)
        from solo_field.report x join solo_field.assignment t on t.id=x.task
        where t.enabled and (me.is_manager or t.personnel_id=me.personnel_id)
), '[]'::jsonb));
  end if;

  if op is null or op not in ('submit','correct','accepted','rejected')
      or (op='submit')=me.is_manager then raise exception 'FIELD_ROLE'; end if;
  if cmd - array['op','request','task','day','rev','note','quantity'] <> '{}'::jsonb
     or not (cmd ?& array['request','task','day','rev','note'])
     or (cmd ? 'quantity')<>(op='submit')
     or jsonb_typeof(cmd->'note')<>'string' or length(cmd->>'note')>240
     or jsonb_typeof(cmd->'rev')<>'number' or (cmd->>'rev') !~ '^[0-9]{1,8}$'
     or coalesce(cmd->>'day','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     or cmd->>'request' is null then raise exception 'FIELD_INVALID'; end if;
  k := (cmd->>'request')::uuid;
  msg := btrim(cmd->>'note');
  d := (cmd->>'day')::date;
  select * into a from solo_field.assignment where id=(cmd->>'task')::uuid and enabled
    and (me.is_manager or personnel_id=me.personnel_id) for update;
  if not found then raise exception 'FIELD_SCOPE'; end if;
  select * into prior from solo_field.event where request_id=k;
  if found then
    if prior.actor<>me.uid or prior.payload<>cmd then raise exception 'FIELD_CONFLICT'; end if;
    return prior.snapshot;
  end if;
  if d<a.starts or d>a.ends or d>today then raise exception 'FIELD_DATE'; end if;
  select * into r from solo_field.report where task=a.id and day=d for update;
  if coalesce(r.revision,0)<>(cmd->>'rev')::integer then raise exception 'FIELD_CONFLICT'; end if;
  if op='submit' then
    if r.id is not null and r.state<>'correct' then raise exception 'FIELD_CLOSED'; end if;
    if jsonb_typeof(cmd->'quantity') is distinct from 'number' then raise exception 'FIELD_QUANTITY'; end if;
    q := (cmd->>'quantity')::numeric;
    if q<=0 or q>99999 or q<>round(q,3) or (a.unit='Sefer' and q<>trunc(q))
       or (a.unit='Saat' and q>24) or (a.unit='Yevmiye' and q>1) then raise exception 'FIELD_QUANTITY'; end if;
    if r.id is null then
      insert into solo_field.report(id,task,day,quantity,note,feedback,revision,state)
      values(gen_random_uuid(),a.id,d,q,msg,'',1,'pending') returning * into r;
    else
      update solo_field.report set quantity=q,note=msg,feedback='',state='pending',
        revision=revision+1,updated_at=now() where id=r.id returning * into r;
    end if;
  else
    if r.id is null or r.state<>'pending' then raise exception 'FIELD_CLOSED'; end if;
    if op<>'accepted' and msg !~ '[^[:space:]]' then raise exception 'FIELD_REASON'; end if;
    update solo_field.report set state=op,feedback=msg,revision=revision+1,updated_at=now()
      where id=r.id returning * into r;
  end if;
  insert into solo_field.event values(k,me.uid,r.id,cmd,to_jsonb(r),now());
  insert into public.solo_field_signal(recipient,seq)
    select uid,1 from solo_field.access where enabled and
      (is_manager or personnel_id=a.personnel_id) order by uid
    on conflict(recipient) do update set seq=solo_field_signal.seq+1;
  return to_jsonb(r);
end $$;

create function public.solo_field_command(cmd jsonb) returns jsonb language sql
 security invoker set search_path='' as $$ select solo_field.run(cmd); $$;
revoke all on function solo_field.run(jsonb),public.solo_field_command(jsonb) from public,anon,authenticated;
grant execute on function solo_field.run(jsonb),public.solo_field_command(jsonb) to authenticated;
commit;
