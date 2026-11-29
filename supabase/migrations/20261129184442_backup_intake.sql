-- One file per expiring capability. Raw backup intake does not import company records.
create table solo_central.backup_intakes(
 id uuid primary key,
 channel uuid not null references solo_access.devices(channel),
 token_hash text not null check(token_hash~'^[a-f0-9]{64}$'),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null check(expires_at>created_at and expires_at<=created_at+interval'2 hours'),
 max_bytes integer not null default 33554432 check(max_bytes between 1 and 33554432),
 state text not null default 'open' check(state in('open','uploading','complete','revoked')),
 file_name text,expected_bytes integer,expected_sha256 text,
 started_at timestamptz,completed_at timestamptz,
 check((file_name is null)=(expected_bytes is null) and (file_name is null)=(expected_sha256 is null)),
 check(expected_bytes between 1 and max_bytes),
 check(expected_sha256~'^[a-f0-9]{64}$'),
 check((state='complete')=(completed_at is not null))
);
create index backup_intake_channel on solo_central.backup_intakes(channel,created_at);
create table solo_central.backup_intake_parts(
 intake_id uuid not null references solo_central.backup_intakes(id),
 part integer not null check(part between 0 and 127),
 content bytea not null check(octet_length(content) between 1 and 262144),
 sha256 text not null check(sha256=encode(sha256(content),'hex')),
 primary key(intake_id,part)
);
alter table solo_central.backup_intakes enable row level security;
alter table solo_central.backup_intake_parts enable row level security;
revoke all on solo_central.backup_intakes,solo_central.backup_intake_parts from public,anon,authenticated;
grant select,insert,update on solo_central.backup_intakes to service_role;
grant select,insert on solo_central.backup_intake_parts to service_role;

create function public.solo_backup_intake(p_id uuid,p_token_hash text,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r solo_central.backup_intakes%rowtype; n integer;b bytea;h text;part_id integer;expected integer;previous text;parts jsonb;
begin
 select * into r from solo_central.backup_intakes where id=p_id for update;
 if not found or r.token_hash is distinct from p_token_hash or r.expires_at<=now() or r.state='revoked' or not exists(select 1 from solo_access.devices where channel=r.channel and enabled and expires_at>now())then raise exception using errcode='28000',message='Access denied';end if;
 if p_action not in('status','begin','part','finish') or jsonb_typeof(p_data)is distinct from'object' then raise exception 'Invalid action';end if;
 if p_action in('status','finish')and p_data<>'{}'::jsonb then raise exception 'Invalid data';end if;
 if p_action='begin' then
  if (select count(*)from jsonb_object_keys(p_data))<>3 or jsonb_typeof(p_data->'name')is distinct from'string' or jsonb_typeof(p_data->'bytes')is distinct from'number' or jsonb_typeof(p_data->'sha256')is distinct from'string' or length(p_data->>'name')not between 1 and 200 or (p_data->>'name')~'[[:cntrl:]]' or (lower(p_data->>'name')~'\.(sahapro|zip|json)$')is not true or ((p_data->>'sha256')~'^[a-f0-9]{64}$')is not true then raise exception 'Invalid file';end if;
  n:=(p_data->>'bytes')::integer;if n<1 or n>r.max_bytes then raise exception 'Invalid file size';end if;
  if r.state='open' then
   if pg_database_size(current_database())+n*2::bigint+16777216>419430400 then raise exception 'Capacity unavailable';end if;
   update solo_central.backup_intakes set state='uploading',file_name=p_data->>'name',expected_bytes=n,expected_sha256=p_data->>'sha256',started_at=now()where id=p_id returning * into r;
  elsif r.file_name is distinct from(p_data->>'name')or r.expected_bytes is distinct from n or r.expected_sha256 is distinct from(p_data->>'sha256')then raise exception 'OP_CONFLICT';end if;
 elsif p_action='part' then
  if r.state='open' or (select count(*)from jsonb_object_keys(p_data))<>3 or jsonb_typeof(p_data->'part')is distinct from'number' or jsonb_typeof(p_data->'base64')is distinct from'string' or jsonb_typeof(p_data->'sha256')is distinct from'string' or length(p_data->>'base64')>349528 then raise exception 'Invalid part';end if;
  part_id:=(p_data->>'part')::integer;
  if part_id<0 or part_id>=ceil(r.expected_bytes::numeric/262144)::integer then raise exception 'Invalid part';end if;
  b:=decode(p_data->>'base64','base64');expected:=least(262144,r.expected_bytes-part_id*262144);h:=encode(sha256(b),'hex');
  if replace(encode(b,'base64'),E'\n','')is distinct from(p_data->>'base64')or octet_length(b)<>expected or h is distinct from(p_data->>'sha256')then raise exception 'Checksum differs';end if;
  select sha256 into previous from solo_central.backup_intake_parts where intake_id=p_id and part=part_id;
  if found then if previous<>h then raise exception 'OP_CONFLICT';end if;
  else
   if r.state<>'uploading' then raise exception 'Completed intake is immutable';end if;
   if pg_database_size(current_database())+1048576>419430400 then raise exception 'Capacity unavailable';end if;
   insert into solo_central.backup_intake_parts(intake_id,part,content,sha256)values(p_id,part_id,b,h);
  end if;
 elsif p_action='finish' then
  if r.state='open' then raise exception 'Incomplete file';end if;
  if r.state<>'complete' then
   select count(*),string_agg(content,''::bytea order by part)into n,b from solo_central.backup_intake_parts where intake_id=p_id;
   if n<>ceil(r.expected_bytes::numeric/262144)::integer or octet_length(b)<>r.expected_bytes then raise exception 'Incomplete file';end if;
   if encode(sha256(b),'hex')<>r.expected_sha256 then raise exception 'Checksum differs';end if;
   update solo_central.backup_intakes set state='complete',completed_at=now()where id=p_id returning * into r;
  end if;
 end if;
 select coalesce(jsonb_agg(part order by part),'[]'::jsonb)into parts from solo_central.backup_intake_parts where intake_id=p_id;
 return jsonb_build_object('id',r.id,'state',r.state,'name',r.file_name,'bytes',r.expected_bytes,'sha256',r.expected_sha256,'max_bytes',r.max_bytes,'parts',parts,'expires_at',r.expires_at,'completed_at',r.completed_at);
end;$$;
revoke all on function public.solo_backup_intake(uuid,text,text,jsonb)from public,anon,authenticated;
grant execute on function public.solo_backup_intake(uuid,text,text,jsonb)to service_role;
