-- Isolated SOLO Saha activation and roster. Only a digest of each bearer code is kept.
begin;
alter table solo_field.access add column device_session uuid;
create table solo_field.roster (
  pid text primary key check(length(pid) between 1 and 100 and pid<>'@owner'),
  label text not null check(length(btrim(label)) between 1 and 90)
);
create unique index roster_name on solo_field.roster(solo_field.name_key(label));
insert into solo_field.roster select personnel_id,worker from solo_field.access where not is_manager;
create table solo_field.ticket (
  digest text primary key check(digest ~ '^[a-f0-9]{64}$'),
  target text not null,
  deadline timestamptz not null, used_at timestamptz,
  reservation uuid, reserved_until timestamptz,
  issued_by uuid references solo_field.access(uid),
  check((target='@owner')=(issued_by is null))
);
create table solo_field.control_log (
  id uuid primary key default gen_random_uuid(), actor uuid not null references solo_field.access(uid),
  operation text not null, target text not null, at timestamptz not null default now()
);
alter table solo_field.roster enable row level security;
alter table solo_field.ticket enable row level security;
alter table solo_field.control_log enable row level security;
revoke all on all tables in schema solo_field from public,anon,authenticated;

-- A service-only edge handler calls this before creating any Auth identity, and again
-- after successful sign-in. Never accept a role, worker ID or session from the browser.
create function public.solo_field_activate(hash_in text, nonce_in uuid, account_in uuid default null, session_in uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  t solo_field.ticket;
  old_uid uuid;
  label_in text;
begin
  if nonce_in is null then raise exception 'FIELD_TICKET'; end if;
  select * into t from solo_field.ticket where digest=hash_in and deadline>now() and used_at is null for update;
  if not found then raise exception 'FIELD_TICKET'; end if;
  perform pg_advisory_xact_lock(hashtextextended(t.target,1));
  if t.target='@owner' then
    select uid into old_uid from solo_field.access where is_manager;
  else
    select label into label_in from solo_field.roster where pid=t.target;
    if not found then raise exception 'FIELD_TICKET'; end if;
    select uid into old_uid from solo_field.access where personnel_id=t.target;
  end if;
  if account_in is null then
    if t.reserved_until>now() then raise exception 'FIELD_TICKET'; end if;
    update solo_field.ticket set reservation=nonce_in,reserved_until=now()+interval '60 seconds' where digest=hash_in;
    return jsonb_build_object('account',old_uid);
  end if;
  if t.reservation is distinct from nonce_in or t.reserved_until is null or t.reserved_until<=now()
     or session_in is null or not exists(select from auth.sessions where id=session_in and user_id=account_in)
     or (old_uid is not null and old_uid<>account_in) then raise exception 'FIELD_TICKET'; end if;
  if old_uid is null then
    insert into solo_field.access(uid,personnel_id,worker,is_manager,device_session)
      values(account_in,nullif(t.target,'@owner'),label_in,t.target='@owner',session_in);
  else
    update solo_field.access set enabled=true,device_session=session_in where uid=account_in;
  end if;
  update solo_field.ticket set used_at=now() where digest=hash_in;
  insert into solo_field.control_log(actor,operation,target) values(account_in,'activated',t.target);
  return jsonb_build_object('activated',true);
end $$;
revoke all on function public.solo_field_activate(text,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.solo_field_activate(text,uuid,uuid,uuid) to service_role;

create function solo_field.notify_change(who text) returns void language sql set search_path='' as $$
  insert into public.solo_field_signal(recipient,seq)
    select uid,1 from solo_field.access where is_manager or personnel_id=who or who is null order by uid
    on conflict(recipient) do update set seq=solo_field_signal.seq+1;
$$;
create function solo_field.manage(me solo_field.access,cmd jsonb) returns jsonb language plpgsql
set search_path='' as $$
declare
  op text:=cmd->>'op';
  k text:=cmd->>'id';
  title text:=btrim(cmd->>'label');
  person solo_field.roster;
  site solo_field.site_ref;
  code text;
  reply jsonb:='{"ok":true}';
  day date:=(now() at time zone 'Europe/Istanbul')::date;
begin
  if not me.is_manager or octet_length(cmd::text)>2048 then raise exception 'FIELD_ROLE'; end if;
  if op in ('staff','vehicle','party','site') then
    if nullif(title,'') is null or length(title)>90 or title ~ '[[:cntrl:]]'
       or cmd - array['op','id','label','party']<>'{}'::jsonb then raise exception 'FIELD_INVALID'; end if;
    k:=coalesce(k,gen_random_uuid()::text);
    if k !~ '^[a-zA-Z0-9_-]{1,100}$' then raise exception 'FIELD_INVALID'; end if;
    if op='staff' then
      insert into solo_field.roster values(k,title);
    elsif op='vehicle' then
      insert into solo_field.fleet(id,label) values(k,title);
    elsif op='party' then
      insert into solo_field.party_ref values(k,title,title);
    else
      insert into solo_field.site_ref values(k,cmd->>'party',title);
    end if;
    reply:=jsonb_build_object('id',k);
  elsif op in ('invite','disable','cancel_invite','assign') then
    select * into person from solo_field.roster where pid=k for update;
    if not found then raise exception 'FIELD_SCOPE'; end if;
    if op='assign' then
      select * into site from solo_field.site_ref where id=cmd->>'site';
      if not found or not exists(select from solo_field.access where personnel_id=k and enabled)
        or nullif(title,'') is null or length(title)>90
        or coalesce(cmd->>'unit','') not in ('Sefer','Saat','Ton','Yevmiye')
        or coalesce(cmd->>'day','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        or (cmd->>'day')::date not between day and day+90 then raise exception 'FIELD_INVALID'; end if;
      if exists(select from solo_field.assignment where personnel_id=k and site_id=site.id and enabled
          and (cmd->>'day')::date between starts and ends and solo_field.name_key(activity)=solo_field.name_key(title))
        then raise exception 'FIELD_CONFLICT'; end if;
      insert into solo_field.assignment(personnel_id,site_id,site,worker,activity,unit,starts,ends)
      values(k,site.id,site.name,person.label,title,cmd->>'unit',(cmd->>'day')::date,(cmd->>'day')::date);
    else
      update solo_field.ticket set used_at=now() where target=k and used_at is null;
      if op='invite' then
        code:=replace(gen_random_uuid()::text,'-','');
        insert into solo_field.ticket(digest,target,deadline,issued_by)
          values(encode(sha256(convert_to(code,'UTF8')),'hex'),k,now()+interval '24 hours',me.uid);
        reply:=jsonb_build_object('code',code);
      elsif op='disable' then
        update solo_field.access set enabled=false where personnel_id=k;
      end if;
    end if;
  elsif op='retire_vehicle' then
    update solo_field.fleet set enabled=false where id=k and enabled;
    if not found then raise exception 'FIELD_SCOPE'; end if;
  else raise exception 'FIELD_INVALID'; end if;
  insert into solo_field.control_log(actor,operation,target) values(me.uid,op,k);
  perform solo_field.notify_change(case when op in ('vehicle','retire_vehicle') then null else k end);
  return reply;
exception when unique_violation then raise exception 'FIELD_CONFLICT';
end $$;

-- A single authenticated gateway. Even an unexpired token from a replaced phone is denied.
revoke execute on all functions in schema solo_field from public,anon,authenticated;
create function solo_field.gateway(cmd jsonb) returns jsonb language plpgsql
security definer set search_path='' as $$
declare
  me solo_field.access;
  output jsonb;
begin
  select * into me from solo_field.access where uid=auth.uid() and enabled for share;
  if not found or (me.device_session is not null and me.device_session::text is distinct from
      (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id')) then
    raise exception 'FIELD_ACCESS' using errcode='42501';
  end if;
  if cmd->>'op' in ('staff','vehicle','party','site','invite','cancel_invite','disable','assign','retire_vehicle') then
    return solo_field.manage(me,cmd);
  end if;
  output:=solo_field.run(cmd);
  if cmd='{"op":"feed"}'::jsonb then
    output:=output||jsonb_build_object('name',me.worker,'team',case when me.is_manager then
      coalesce((select jsonb_agg(jsonb_build_object('id',p.pid,'label',p.label,'active',coalesce(a.enabled,false),
        'invited',exists(select from solo_field.ticket where target=p.pid and used_at is null and deadline>now()))
        order by p.label) from solo_field.roster p left join solo_field.access a on a.personnel_id=p.pid),'[]'::jsonb)
      else null end);
  end if;
  return output;
end $$;
revoke all on function solo_field.gateway(jsonb) from public,anon,authenticated;
grant execute on function solo_field.gateway(jsonb) to authenticated;
create or replace function public.solo_field_command(cmd jsonb) returns jsonb language sql
 security invoker set search_path='' as $$ select solo_field.gateway(cmd); $$;
-- No implicit service/API table access for newly added control data.
commit;
