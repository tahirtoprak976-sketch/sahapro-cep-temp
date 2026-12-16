-- Separate, non-posting requests. No updates to work, finance, stock or payroll.
begin;
create table solo_field.request (
  id uuid primary key,
  sender uuid not null references solo_field.access(uid),
  worker text not null,
  day date not null,
  kind text not null check(kind in ('fuel','expense','fault','receipt','advance','leave','time')),
  details jsonb not null,
  vehicle text,
  note text not null,
  fingerprint bytea not null,
  state text not null default 'pending' check(state in ('pending','accepted','rejected')),
  feedback text,
  reviewer uuid references solo_field.access(uid),
  reviewed_at timestamptz, created_at timestamptz not null default now()
);
create index request_owner on solo_field.request(sender,day);
create index request_date on solo_field.request(day);
create unique index one_notice on solo_field.request(sender,day,kind,fingerprint) where state<>'rejected';
create unique index one_shift on solo_field.request(sender,day) where kind='time' and state<>'rejected';
create table solo_field.evidence(
  request_id uuid primary key references solo_field.request(id),
  jpeg bytea not null check(octet_length(jpeg) between 100 and 280000)
);
alter table solo_field.evidence enable row level security;
alter table solo_field.request enable row level security;
revoke all on solo_field.evidence, solo_field.request from anon,authenticated,public;

create function solo_field.requests(me solo_field.access,cmd jsonb) returns jsonb language plpgsql
set search_path='' as $$
declare
  today date:=(now() at time zone 'Europe/Istanbul')::date;
  op text:=cmd->>'op';
  k text:=cmd->>'kind';
  req uuid:=(cmd->>'request')::uuid;
  x jsonb:=cmd->'details';
  msg text:=btrim(cmd->>'note');
  vehicle_label text;
  jpg bytea;
  sig bytea;
  row_in solo_field.request;
  who text;
begin
  if req is null or octet_length(cmd::text)>380000 then raise exception 'FIELD_INVALID'; end if;
  if op='evidence' then
    select e.jpeg into jpg from solo_field.evidence e join solo_field.request r on r.id=e.request_id
      where e.request_id=req and (me.is_manager or r.sender=me.uid);
    if not found then raise exception 'FIELD_SCOPE'; end if;
    return jsonb_build_object('jpeg',replace(encode(jpg,'base64'),chr(10),''));
  end if;
  if op='review_request' then
    if not me.is_manager or cmd-array['op','request','reviewed','state','note']<>'{}'::jsonb
      or cmd->'reviewed' is distinct from 'true'::jsonb
      or coalesce(cmd->>'state','') not in ('accepted','rejected')
      or jsonb_typeof(cmd->'note') is distinct from 'string' or length(msg)>240
      or (cmd->>'state'='rejected' and msg !~ '[^[:space:]]') then raise exception 'FIELD_REASON'; end if;
    update solo_field.request set state=cmd->>'state',feedback=msg,reviewer=me.uid,reviewed_at=now()
      where id=req and state='pending' returning * into row_in;
    if not found then raise exception 'FIELD_CLOSED'; end if;
    select personnel_id into who from solo_field.access where uid=row_in.sender;
  elsif op='send_request' then
    if me.is_manager or cmd-array['op','request','day','kind','details','note','photo']<>'{}'::jsonb
      or cmd->>'day' is distinct from today::text
      or jsonb_typeof(cmd->'note') is distinct from 'string' or length(msg)>240
      or jsonb_typeof(x) is distinct from 'object' or octet_length(x::text)>640
      or coalesce(k,'') not in ('fuel','expense','fault','receipt','advance','leave','time') then
        raise exception 'FIELD_INVALID'; end if;
    if k in ('fuel','fault') then
      select label into vehicle_label from solo_field.fleet where id=x->>'vehicle' and enabled for share;
      if not found then raise exception 'FIELD_VEHICLE'; end if;
    end if;
    if k='fuel' then
      if x-array['vehicle','source','ml']<>'{}'::jsonb or coalesce(x->>'source','') not in ('depot','station')
        or jsonb_typeof(x->'ml') is distinct from 'number' or x->>'ml' !~ '^[1-9][0-9]{0,7}$'
        then raise exception 'FIELD_INVALID'; end if;
    elsif k='expense' or k='advance' then
      if x-array['kurus']<>'{}'::jsonb or jsonb_typeof(x->'kurus') is distinct from 'number'
         or x->>'kurus' !~ '^[1-9][0-9]{0,10}$' or (k='expense' and msg !~ '[^[:space:]]')
         then raise exception 'FIELD_INVALID'; end if;
    elsif k='fault' then
      if x-array['vehicle','urgent']<>'{}'::jsonb or jsonb_typeof(x->'urgent') is distinct from 'boolean'
         or msg !~ '[^[:space:]]' then raise exception 'FIELD_INVALID'; end if;
    elsif k='receipt' then
      if x<>'{}'::jsonb or not (cmd ? 'photo') then raise exception 'FIELD_PHOTO'; end if;
    elsif k='leave' then
      if x-array['start','end','category']<>'{}'::jsonb
        or coalesce(x->>'category','') not in ('annual','personal','unpaid','other')
        or coalesce(x->>'start','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        or coalesce(x->>'end','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        or (x->>'start')::date<today or (x->>'end')::date<(x->>'start')::date
        then raise exception 'FIELD_DATE'; end if;
    elsif k='time' then
      if x-array['start','end','rest']<>'{}'::jsonb or jsonb_typeof(x->'rest') is distinct from 'number'
        or coalesce(x->>'start','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or coalesce(x->>'end','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or x->>'rest' !~ '^[0-9]{1,4}$'
        or extract(epoch from ((x->>'end')::time-(x->>'start')::time))<=(x->>'rest')::int*60
        then raise exception 'FIELD_TIME'; end if;
    end if;
    if cmd ? 'photo' then
      if k not in ('receipt','fuel','expense','fault') or jsonb_typeof(cmd->'photo') is distinct from 'string'
        or (cmd->>'photo') !~ '^[a-zA-Z0-9+/]+={0,2}$' then raise exception 'FIELD_PHOTO'; end if;
      jpg:=decode(cmd->>'photo','base64');
      if octet_length(jpg) not between 100 and 280000 or substring(jpg for 3)<>decode('ffd8ff','hex')
        or substring(jpg from octet_length(jpg)-1)<>decode('ffd9','hex') then raise exception 'FIELD_PHOTO'; end if;
    end if;
    sig:=sha256(convert_to(x::text||case when k='receipt' then encode(sha256(jpg),'hex')
      when k='fault' then msg else '' end,'UTF8'));
    perform pg_advisory_xact_lock(hashtextextended(me.uid::text,2));
    select * into row_in from solo_field.request where id=req;
    if found then
      if row_in.sender<>me.uid or row_in.day<>today or row_in.kind<>k or row_in.details<>x or row_in.note<>msg
        or (select jpeg from solo_field.evidence where request_id=req) is distinct from jpg then raise exception 'FIELD_CONFLICT'; end if;
      return jsonb_build_object('state',row_in.state);
    end if;
    if (select count(*) from solo_field.request where sender=me.uid and day=today)>=50 then raise exception 'FIELD_LIMIT'; end if;
    if jpg is not null then
      perform pg_advisory_xact_lock(172,990);
      if (select coalesce(sum(octet_length(jpeg)),0) from solo_field.evidence)+octet_length(jpg)>120000000 then
        raise exception 'FIELD_STORAGE'; end if;
    end if;
    insert into solo_field.request(id,sender,worker,day,kind,details,vehicle,note,fingerprint)
      values(req,me.uid,me.worker,today,k,x,vehicle_label,msg,sig) returning * into row_in;
    if jpg is not null then insert into solo_field.evidence values(req,jpg);end if;
    who:=me.personnel_id;
  else raise exception 'FIELD_INVALID'; end if;
  perform solo_field.notify_change(who);
  return jsonb_build_object('state',row_in.state);
exception when unique_violation then raise exception 'FIELD_CONFLICT';
end $$;

alter function solo_field.gateway(jsonb) rename to team_gateway;
revoke all on function solo_field.team_gateway(jsonb),solo_field.requests(solo_field.access,jsonb) from public,anon,authenticated;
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
  if cmd->>'op' in ('send_request','review_request','evidence') then return solo_field.requests(me,cmd); end if;
  output:=solo_field.team_gateway(cmd);
  if cmd='{"op":"feed"}'::jsonb then
    output:=output||jsonb_build_object('requests',coalesce((select jsonb_agg(jsonb_build_object(
      'id',r.id,'day',r.day,'worker',r.worker,'kind',r.kind,'details',r.details,'vehicle',r.vehicle,
      'note',r.note,'state',r.state,'feedback',r.feedback,'photo',exists(select from solo_field.evidence where request_id=r.id))
      order by r.created_at desc) from solo_field.request r where (me.is_manager or r.sender=me.uid)
      and (r.state='pending' or r.day>=(now() at time zone 'Europe/Istanbul')::date-30)),'[]'::jsonb));
  end if;
  return output;
end $$;
revoke all on function solo_field.gateway(jsonb) from public,anon,authenticated;
grant execute on function solo_field.gateway(jsonb) to authenticated;
create or replace function public.solo_field_command(cmd jsonb) returns jsonb language sql
 security invoker set search_path='' as $$ select solo_field.gateway(cmd); $$;
commit;
