-- Server-side fence. Only the active manager can claim an accepted source.
-- A lost reply never frees a reservation. No SOLO price, customer balance or receipt ID leaves the device.
begin;
create table solo_field.transfer (
  kind text not null check(kind in ('work','cash','request')),
  source_id uuid not null,
  holder bytea not null,
  actor uuid not null references solo_field.access(uid),
  claimed_at timestamptz not null default now(),
  finished_at timestamptz,
  primary key(kind,source_id)
);
alter table solo_field.transfer enable row level security;
revoke all on solo_field.transfer from public,anon,authenticated;
create function solo_field.bridge(cmd jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me solo_field.access;
  k text:=cmd->>'kind';
  op text:=cmd->>'op';
  sid uuid;
  stamp bytea;
  link solo_field.transfer;
  payload jsonb;
begin
  select * into me from solo_field.access where uid=auth.uid() and is_manager and enabled for share;
  if not found or me.device_session is null or me.device_session::text is distinct from
    (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id')
    or not exists(select from auth.sessions where id=me.device_session and user_id=me.uid)
    then raise exception 'FIELD_ACCESS' using errcode='42501'; end if;
  if cmd='{"op":"inbox"}'::jsonb then
    payload:=solo_field.gateway('{"op":"feed"}');
    return payload||jsonb_build_object(
      'links',coalesce((select jsonb_agg(jsonb_build_object('id',source_id,'kind',kind,'done',finished_at is not null)) from solo_field.transfer),'[]'::jsonb),
      'siteKeys',coalesce((select jsonb_object_agg(id::text,site_id) from solo_field.assignment where enabled),'{}'::jsonb),
      'archive',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'day',r.day,'worker',r.worker,'kind',r.kind,
         'details',r.details,'vehicle',r.vehicle,'note',r.note,'state',r.state,'feedback',r.feedback,
         'photo',exists(select from solo_field.evidence where request_id=r.id))) from solo_field.request r
         where r.state='accepted' and r.day<(now() at time zone 'Europe/Istanbul')::date-30
         and not exists(select from solo_field.transfer t where t.kind='request' and t.source_id=r.id and t.finished_at is not null)),'[]'::jsonb));
  end if;
  if coalesce(op,'') not in ('reserve','finish') or coalesce(k,'') not in ('cash','work','request')
    or cmd-array['op','kind','source','token']<>'{}'::jsonb or coalesce(cmd->>'token','') !~ '^[0-9a-f]{64}$'
    or cmd->>'source' is null then raise exception 'FIELD_INVALID';end if;
  sid:=(cmd->>'source')::uuid;
  stamp:=sha256(convert_to(cmd->>'token','UTF8'));
  if k='work' then
    perform 1 from solo_field.report where id=sid and state='accepted' for share;
  elsif k='cash' then
    perform 1 from solo_field.cash_notice where id=sid and state='accepted' for share;
  else
    perform 1 from solo_field.request where id=sid and state='accepted' for share;
  end if;
  if not found then raise exception 'FIELD_CLOSED';end if;
  if op='reserve' then
    insert into solo_field.transfer(kind,source_id,actor,holder) values(k,sid,me.uid,stamp) on conflict do nothing;
  end if;
  select * into link from solo_field.transfer where kind=k and source_id=sid for update;
  if not found or link.holder<>stamp or link.actor<>me.uid then raise exception 'FIELD_HELD';end if;
  if op='finish' and link.finished_at is null then
    update solo_field.transfer set finished_at=now() where kind=k and source_id=sid returning * into link;
  end if;
  return jsonb_build_object('done',link.finished_at is not null);
end $$;
revoke all on function solo_field.bridge(jsonb) from public,anon,authenticated;
grant execute on function solo_field.bridge(jsonb) to authenticated;
create function public.solo_field_bridge(cmd jsonb) returns jsonb language sql security invoker
 set search_path='' as $$ select solo_field.bridge(cmd); $$;
revoke all on function public.solo_field_bridge(jsonb) from public,anon;
grant execute on function public.solo_field_bridge(jsonb) to authenticated;
commit;
