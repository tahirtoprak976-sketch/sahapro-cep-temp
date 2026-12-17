-- Apply once in a dedicated SOLO pilot, after Auth and the Realtime publication are enabled.
-- Fail closed on existing objects. This file is deliberately outside production migrations.
begin;
create schema solo_field;
revoke all on schema solo_field from public, anon, authenticated;
grant usage on schema solo_field to authenticated;

-- Permission bindings only. Personnel, fleet and sites remain authoritative in SOLO.
create table solo_field.access (
  uid uuid primary key references auth.users(id),
  worker text,
  personnel_id text unique check(length(btrim(personnel_id)) between 1 and 100),
  enabled boolean not null default true,
  is_manager boolean not null default false,
  check(is_manager = (personnel_id is null)),
  check(is_manager or nullif(btrim(worker),'') is not null)
);
create table solo_field.fleet (
  id text primary key, label text not null unique, enabled boolean not null default true
);
create table solo_field.assignment (
  id uuid primary key default gen_random_uuid(),
  personnel_id text not null references solo_field.access(personnel_id),
  site_id text not null,
  site text not null, worker text not null,
  activity text not null, unit text not null check(unit in ('Sefer','Saat','Ton','Yevmiye','Adet','m³')),
  starts date not null, ends date not null, enabled boolean not null default true,
  check(starts<=ends),
  check(length(btrim(site_id))>0)
);
create index on solo_field.assignment(personnel_id,ends);
-- Minimal read-only directory, visible to managers only. Never copy prices or contacts.
create table solo_field.party_ref (
  id text primary key, name text not null, label text not null unique
);
create table solo_field.site_ref (
  id text primary key, party text not null references solo_field.party_ref(id),
  name text not null, unique(party,name)
);
alter table solo_field.party_ref enable row level security;
alter table solo_field.site_ref enable row level security;
-- A pilot report is one daily total per assignment and actual vehicle, never a payroll or work entry.
create table solo_field.report (
  id uuid primary key, task uuid references solo_field.assignment(id),
  submitted_by text not null references solo_field.access(personnel_id),
  worker text not null,
  proposal jsonb, resolution jsonb,
  check ((task is null)=(proposal is not null)),
  vehicle_id text not null references solo_field.fleet(id),
  vehicle text not null, unit text not null check(unit in ('Sefer','Saat','Ton','Yevmiye')),
  day date not null, quantity numeric not null check(quantity>0 and quantity<=99999),
  note text not null, feedback text not null, revision integer not null,
  state text not null check(state in ('pending','correct','accepted','rejected')),
  updated_at timestamptz not null default now(),
  check ((resolution is not null)=(task is null and state='accepted')),
  unique(task,day,vehicle_id)
);
create function solo_field.name_key(input text) returns text language sql immutable strict
 set search_path='' as $$ select lower(translate(regexp_replace(input,'[[:space:]]+','','g'),'İI','iı')) $$;
revoke all on function solo_field.name_key(text) from public,anon,authenticated;
create unique index proposal_daily on solo_field.report
 (submitted_by,day,vehicle_id,solo_field.name_key(proposal->>'customer'),
  solo_field.name_key(proposal->>'site'),solo_field.name_key(proposal->>'activity'))
 where task is null and state<>'rejected';
create table solo_field.event (
  request_id uuid primary key, actor uuid not null references solo_field.access(uid),
  report_id uuid not null references solo_field.report(id),
  payload jsonb not null, snapshot jsonb not null, at timestamptz not null default now()
);
create index on solo_field.event(report_id,at);
create index on solo_field.event(actor);
-- A cash notice records physical receipt by the worker only. No customer or cashbook posting.
create table solo_field.cash_notice (
  id uuid primary key, personnel_id text not null references solo_field.access(personnel_id),
  worker text not null, day date not null, payer text not null,
  kurus bigint not null check(kurus between 1 and 99999999999),
  state text not null check(state in ('pending','accepted','rejected')),
  feedback text not null default '', created_at timestamptz not null default now()
);
create unique index cash_no_repeat on solo_field.cash_notice
 (personnel_id,day,lower(regexp_replace(payer,'[[:space:]]+','','g')),kurus) where state<>'rejected';
create table solo_field.cash_event (
  request_id uuid primary key, actor uuid not null references solo_field.access(uid),
  notice_id uuid not null references solo_field.cash_notice(id),
  payload jsonb not null, snapshot jsonb not null, at timestamptz not null default now()
);
alter table solo_field.cash_notice enable row level security;
alter table solo_field.cash_event enable row level security;
alter table solo_field.fleet enable row level security;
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
  v solo_field.fleet;
  cash solo_field.cash_notice;
  replay solo_field.cash_event;
  target_person text;
  unplanned boolean := cmd->'task'='null'::jsonb;
  proposed jsonb := cmd->'proposal';
  choice jsonb := cmd->'resolution';
  party_name text;
  site_name text;
  result jsonb;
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
      'directory',case when me.is_manager then jsonb_build_object(
        'customers',coalesce((select jsonb_agg(to_jsonb(c) order by c.label) from solo_field.party_ref c),'[]'::jsonb),
        'sites',coalesce((select jsonb_agg(to_jsonb(s) order by s.name) from solo_field.site_ref s),'[]'::jsonb))
        else null end,
      'fleet',coalesce((select jsonb_agg(jsonb_build_object('id',id,'label',label) order by label,id)
        from solo_field.fleet where enabled), '[]'::jsonb),
      'cash',coalesce((select jsonb_agg(to_jsonb(n) - 'personnel_id' order by n.created_at desc,n.id)
        from solo_field.cash_notice n where me.is_manager or n.personnel_id=me.personnel_id), '[]'::jsonb),
      'tasks',coalesce((select jsonb_agg(jsonb_build_object(
        'id',t.id,'site',t.site,'activity',t.activity,
        'worker',t.worker,'unit',t.unit,'starts',t.starts,'ends',t.ends)
        order by t.worker,t.site,t.id)
        from solo_field.assignment t where t.enabled and (me.is_manager or t.personnel_id=me.personnel_id)), '[]'::jsonb),
      'reports',coalesce((select jsonb_agg(
        (case when me.is_manager then to_jsonb(x) else to_jsonb(x)-'resolution' end)-'submitted_by'
        order by x.updated_at desc,x.id)
        from solo_field.report x left join solo_field.assignment t on t.id=x.task
        where (x.task is null or t.enabled) and (me.is_manager or x.submitted_by=me.personnel_id)
), '[]'::jsonb));
  end if;

  if op in ('cash_submit','cash_accept','cash_reject') then
    if (op='cash_submit')=me.is_manager then raise exception 'FIELD_ROLE'; end if;
    if cmd->>'request' is null then raise exception 'FIELD_INVALID'; end if;
    k := (cmd->>'request')::uuid;
    perform pg_advisory_xact_lock(hashtextextended(k::text,0));
    select * into replay from solo_field.cash_event where request_id=k;
    if found then
      if replay.actor<>me.uid or replay.payload<>cmd then raise exception 'FIELD_CONFLICT'; end if;
      return replay.snapshot;
    end if;
    if op='cash_submit' then
      if cmd - array['op','request','day','payer','kurus','received'] <> '{}'::jsonb
         or cmd->'received' is distinct from 'true'::jsonb
         or cmd->>'day' is distinct from to_char(today,'YYYY-MM-DD')
         or jsonb_typeof(cmd->'payer') is distinct from 'string'
         or length(btrim(cmd->>'payer')) not between 2 and 90
         or cmd->>'payer' ~ '[[:cntrl:]]'
         or jsonb_typeof(cmd->'kurus') is distinct from 'number'
         or cmd->>'kurus' !~ '^[1-9][0-9]{0,10}$' then raise exception 'FIELD_CASH'; end if;
      insert into solo_field.cash_notice(id,personnel_id,worker,day,payer,kurus,state)
        values(k,me.personnel_id,me.worker,today,btrim(cmd->>'payer'),(cmd->>'kurus')::bigint,'pending')
        on conflict do nothing returning * into cash;
      if not found then raise exception 'FIELD_DUPLICATE_CASH'; end if;
    else
      if cmd - array['op','request','id','feedback','reviewed'] <> '{}'::jsonb
         or cmd->'reviewed' is distinct from 'true'::jsonb
         or jsonb_typeof(cmd->'feedback') is distinct from 'string'
         or length(cmd->>'feedback')>240 then raise exception 'FIELD_CASH'; end if;
      if op='cash_reject' and cmd->>'feedback' !~ '[^[:space:]]' then raise exception 'FIELD_REASON'; end if;
      update solo_field.cash_notice set state=case when op='cash_accept' then 'accepted' else 'rejected' end,
        feedback=btrim(cmd->>'feedback') where id=(cmd->>'id')::uuid and state='pending' returning * into cash;
      if not found then raise exception 'FIELD_CLOSED'; end if;
    end if;
    target_person:=cash.personnel_id;
    result:=to_jsonb(cash)-'personnel_id';
    insert into solo_field.cash_event values(k,me.uid,cash.id,cmd,result,now());
  else
    if op is null or op not in ('submit','correct','accepted','rejected')
        or (op='submit')=me.is_manager then raise exception 'FIELD_ROLE'; end if;
    if cmd - array['op','request','task','day','rev','note','quantity','vehicle','unit','report','proposal','resolution'] <> '{}'::jsonb
       or not (cmd ?& array['request','task','day','rev','note'])
       or (cmd ? 'proposal')<>(unplanned and op='submit')
       or (cmd ? 'resolution')<>(unplanned and op='accepted')
       or (cmd ? 'quantity')<>(op='submit')
       or (cmd ? 'vehicle')<>(op='submit') or (cmd ? 'unit')<>(op='submit')
       or (cmd ? 'report')<>(cmd->>'rev'<>'0')
       or jsonb_typeof(cmd->'note')<>'string' or length(cmd->>'note')>240
       or jsonb_typeof(cmd->'rev')<>'number' or (cmd->>'rev') !~ '^[0-9]{1,8}$'
       or coalesce(cmd->>'day','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or cmd->>'request' is null then raise exception 'FIELD_INVALID'; end if;
    k := (cmd->>'request')::uuid;
    msg := btrim(cmd->>'note');
    d := (cmd->>'day')::date;
    if unplanned then
      perform pg_advisory_xact_lock(hashtextextended(k::text,0));
      if op='submit' and (jsonb_typeof(proposed)<>'object'
        or proposed - array['customer','site','activity'] <> '{}'::jsonb
        or exists(select 1 from unnest(array['customer','site','activity']) f
          where jsonb_typeof(proposed->f) is distinct from 'string'
            or length(btrim(proposed->>f)) not between 1 and 90
            or proposed->>f ~ '[[:cntrl:]]')) then raise exception 'FIELD_PROPOSAL'; end if;
    else
      select * into a from solo_field.assignment where id=(cmd->>'task')::uuid and enabled
        and (me.is_manager or personnel_id=me.personnel_id) for update;
      if not found then raise exception 'FIELD_SCOPE'; end if;
    end if;
    select * into prior from solo_field.event where request_id=k;
    if found then
      if prior.actor<>me.uid or prior.payload<>cmd then raise exception 'FIELD_CONFLICT'; end if;
      return prior.snapshot-'submitted_by';
    end if;
    if (not unplanned and (d<a.starts or d>a.ends)) or d>today then raise exception 'FIELD_DATE'; end if;
    if op='submit' then
      select * into v from solo_field.fleet where id=cmd->>'vehicle' and enabled for share;
      if not found or coalesce(cmd->>'unit','') not in ('Sefer','Saat','Ton','Yevmiye') then
        raise exception 'FIELD_VEHICLE';
      end if;
    end if;
    if cmd ? 'report' then
      select * into r from solo_field.report where task is not distinct from a.id
        and day=d and id=(cmd->>'report')::uuid
        and (me.is_manager or submitted_by=me.personnel_id) for update;
      if not found then raise exception 'FIELD_SCOPE'; end if;
    end if;
    if not unplanned and op='submit' and exists(select 1 from solo_field.report where task=a.id and day=d
      and vehicle_id=v.id and id is distinct from r.id) then raise exception 'FIELD_CONFLICT'; end if;
    if coalesce(r.revision,0)<>(cmd->>'rev')::integer then raise exception 'FIELD_CONFLICT'; end if;
    if op='submit' then
      if r.id is not null and r.state<>'correct' then raise exception 'FIELD_CLOSED'; end if;
      if jsonb_typeof(cmd->'quantity') is distinct from 'number' then raise exception 'FIELD_QUANTITY'; end if;
      q := (cmd->>'quantity')::numeric;
      if q<=0 or q>99999 or q<>round(q,3) or (cmd->>'unit'='Sefer' and q<>trunc(q))
         or (cmd->>'unit'='Saat' and q>24) or (cmd->>'unit'='Yevmiye' and q>1) then raise exception 'FIELD_QUANTITY'; end if;
      if r.id is null then
        insert into solo_field.report(id,task,submitted_by,worker,proposal,day,vehicle_id,vehicle,unit,quantity,note,feedback,revision,state)
        values(gen_random_uuid(),a.id,me.personnel_id,me.worker,proposed,d,v.id,v.label,cmd->>'unit',q,msg,'',1,'pending') returning * into r;
      else
        update solo_field.report set proposal=proposed,vehicle_id=v.id,vehicle=v.label,unit=cmd->>'unit',quantity=q,note=msg,feedback='',state='pending',
          revision=revision+1,updated_at=now() where id=r.id returning * into r;
      end if;
    else
      if r.id is null or r.state<>'pending' then raise exception 'FIELD_CLOSED'; end if;
      if op<>'accepted' and msg !~ '[^[:space:]]' then raise exception 'FIELD_REASON'; end if;
      if unplanned and op='accepted' then
        if jsonb_typeof(choice)<>'object' or choice-array['mode','customer','site']<>'{}'::jsonb
          or coalesce(choice->>'mode','') not in ('existing','new_site','new_customer') then
          raise exception 'FIELD_MATCH';
        end if;
        if choice->>'mode'='new_customer' then
          if choice ?| array['customer','site'] or exists(select 1 from solo_field.party_ref
            where solo_field.name_key(name)=solo_field.name_key(r.proposal->>'customer')
              or solo_field.name_key(label)=solo_field.name_key(r.proposal->>'customer')) then
            raise exception 'FIELD_EXISTING_CUSTOMER'; end if;
        else
          select label into party_name from solo_field.party_ref where id=choice->>'customer' for share;
          if not found then raise exception 'FIELD_MATCH'; end if;
          if choice->>'mode'='existing' then
            select name into site_name from solo_field.site_ref where id=choice->>'site'
              and party=choice->>'customer' for share;
            if not found then raise exception 'FIELD_MATCH'; end if;
          elsif choice ? 'site' or exists(select 1 from solo_field.site_ref
             where party=choice->>'customer' and solo_field.name_key(name)=solo_field.name_key(r.proposal->>'site')) then
            raise exception 'FIELD_EXISTING_SITE';
          end if;
        end if;
        choice:=choice || jsonb_build_object('customerLabel',coalesce(party_name,r.proposal->>'customer'),
          'siteLabel',coalesce(site_name,r.proposal->>'site'));
      end if;
      update solo_field.report set resolution=choice,state=op,feedback=msg,revision=revision+1,updated_at=now()
        where id=r.id returning * into r;
    end if;
    insert into solo_field.event values(k,me.uid,r.id,cmd,to_jsonb(r),now());
    target_person:=r.submitted_by;
    result:=to_jsonb(r)-'submitted_by';
  end if;
  insert into public.solo_field_signal(recipient,seq)
    select uid,1 from solo_field.access where enabled and
      (is_manager or personnel_id=target_person) order by uid
    on conflict(recipient) do update set seq=solo_field_signal.seq+1;
  return result;
exception when unique_violation then raise exception 'FIELD_CONFLICT';
end $$;

create function public.solo_field_command(cmd jsonb) returns jsonb language sql
 security invoker set search_path='' as $$ select solo_field.run(cmd); $$;
revoke all on function solo_field.run(jsonb),public.solo_field_command(jsonb) from public,anon,authenticated;
grant execute on function solo_field.run(jsonb),public.solo_field_command(jsonb) to authenticated;
commit;
