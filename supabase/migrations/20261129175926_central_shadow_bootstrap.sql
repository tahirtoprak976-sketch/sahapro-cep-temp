-- Dedicated SOLO project. Immutable read-only shadow; never switches the phone's authority.
create schema solo_central;
revoke all on schema solo_central from public,anon,authenticated;
grant usage on schema solo_central to service_role;
alter default privileges in schema solo_central revoke execute on functions from public;

create table solo_central.snapshots(
 id uuid primary key,
 channel uuid not null references solo_access.devices(channel),
 captured_at timestamptz not null,
 created_at timestamptz not null default now(),
 verified_at timestamptz,
 status text not null default 'loading' check(status in ('loading','verified_readonly')),
 manifest jsonb not null check(jsonb_typeof(manifest)='object'),
 manifest_text text not null check(manifest_text::jsonb=manifest),
 manifest_sha256 text not null check(manifest_sha256=encode(sha256(convert_to(manifest_text,'UTF8')),'hex')),
 source_set_sha256 text not null check(source_set_sha256 ~ '^[a-f0-9]{64}$'),
 unique(channel,source_set_sha256),unique(id,channel),
 check((status='verified_readonly')=(verified_at is not null))
);
create index solo_central_capture on solo_central.snapshots(channel,captured_at desc);
create table solo_central.records(
 snapshot_id uuid not null references solo_central.snapshots(id),
 store_name text not null,
 entity_id text not null check(length(entity_id) between 1 and 200),
 canonical_json text not null check(jsonb_typeof(canonical_json::jsonb)='object' and canonical_json::jsonb->>'id'=entity_id),
 payload jsonb generated always as(canonical_json::jsonb) stored,
 sha256 text not null check(sha256=encode(sha256(convert_to(canonical_json,'UTF8')),'hex')),
 primary key(snapshot_id,store_name,entity_id)
);
create index solo_central_record_customer on solo_central.records(snapshot_id,store_name,((payload->>'customer_id')));
create index solo_central_record_date on solo_central.records(snapshot_id,store_name,((payload->>'date')));
create table solo_central.file_chunks(
 snapshot_id uuid not null references solo_central.snapshots(id),
 file_id text not null,part integer not null check(part>=0),
 content bytea not null check(octet_length(content)<=196608),
 sha256 text not null check(sha256=encode(sha256(content),'hex')),
 primary key(snapshot_id,file_id,part)
);
create table solo_central.files(
 snapshot_id uuid not null references solo_central.snapshots(id),
 file_id text not null,
 metadata jsonb not null check(jsonb_typeof(metadata)='object' and metadata->>'id'=file_id),
 content bytea not null,
 bytes bigint not null check(bytes=octet_length(content)),
 sha256 text not null check(sha256=encode(sha256(content),'hex')),
 primary key(snapshot_id,file_id)
);
create table solo_central.heads(
 channel uuid primary key,
 snapshot_id uuid not null,
 foreign key(snapshot_id,channel) references solo_central.snapshots(id,channel)
);
create index solo_central_head_snapshot on solo_central.heads(snapshot_id,channel);
create table solo_central.audit_events(
 id bigint generated always as identity primary key,
 snapshot_id uuid not null references solo_central.snapshots(id),
 event text not null check(event in ('staged','verified')),
 actor text not null default current_user,
 at timestamptz not null default now()
);

create index solo_central_audit_snapshot on solo_central.audit_events(snapshot_id,at);

create function solo_central.protect_verified() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_table_name='snapshots' then
  if old.status='verified_readonly' then raise exception 'Verified snapshot is immutable';end if;
  if tg_op='UPDATE' and (new.manifest_text is distinct from old.manifest_text or new.manifest_sha256 is distinct from old.manifest_sha256 or new.id is distinct from old.id or new.channel is distinct from old.channel or new.captured_at is distinct from old.captured_at or new.source_set_sha256 is distinct from old.source_set_sha256)then raise exception 'Source manifest is immutable';end if;
 elsif exists(select 1 from solo_central.snapshots where (id=old.snapshot_id or id=new.snapshot_id) and status='verified_readonly') then raise exception 'Verified source is immutable';
 end if;
 if tg_op='DELETE' then return old;end if;return new;
end;$$;
create trigger immutable_snapshot before update or delete on solo_central.snapshots for each row execute function solo_central.protect_verified();
create trigger immutable_record before insert or update or delete on solo_central.records for each row execute function solo_central.protect_verified();
create trigger immutable_file before insert or update or delete on solo_central.files for each row execute function solo_central.protect_verified();

create trigger immutable_chunk before insert or update or delete on solo_central.file_chunks for each row execute function solo_central.protect_verified();

create function solo_central.stage_snapshot(p_id uuid,p_manifest text,p_hash text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare m jsonb:=p_manifest::jsonb; old solo_central.snapshots%rowtype; ch uuid; s jsonb; f jsonb; names text[]; total bigint;
begin
 if length(p_manifest)>5242880 or p_hash<>encode(sha256(convert_to(p_manifest,'UTF8')),'hex') or (m->>'format')is distinct from'SAHAPRO_CENTRAL_SHADOW_V1' or (m->>'id')::uuid is distinct from p_id or (m->>'mode')is distinct from'read_only_shadow' or (m->'coverage')is distinct from '{"records":true,"attachments":true,"meta":false,"drafts":false,"credentials":false,"primary_ready":false}'::jsonb or (m->>'schema_version')is distinct from'8' then raise exception 'Invalid shadow manifest';end if;
 if jsonb_typeof(m->'record_count')is distinct from'number' or jsonb_typeof(m->'record_bytes')is distinct from'number' or jsonb_typeof(m->'file_count')is distinct from'number' or jsonb_typeof(m->'file_bytes')is distinct from'number' or jsonb_typeof(m->'captured_at')is distinct from'string' or jsonb_typeof(m->'app_version')is distinct from'string' or jsonb_typeof(m->'channel')is distinct from'string' or jsonb_typeof(m->'source_set_sha256')is distinct from'string' then raise exception 'Missing manifest fields';end if;
 ch:=(m->>'channel')::uuid;
 if not exists(select 1 from solo_access.devices where channel=ch and enabled and expires_at>now()) then raise exception 'SOLO device unavailable';end if;
 perform pg_advisory_xact_lock(hashtextextended(ch::text,151));
 select * into old from solo_central.snapshots where id=p_id for update;
 if found then if old.manifest_sha256<>p_hash then raise exception 'OP_CONFLICT: snapshot changed';end if;return jsonb_build_object('id',old.id,'status',old.status,'replayed',true);end if;
 if exists(select 1 from solo_central.snapshots where channel=ch and source_set_sha256=m->>'source_set_sha256')then raise exception 'Source backup already staged';end if;
 if jsonb_typeof(m->'stores')is distinct from'array' or jsonb_array_length(m->'stores')<>50 or jsonb_typeof(m->'files')is distinct from'array' or jsonb_array_length(m->'files')<>(m->>'file_count')::integer or (m->>'captured_at')::timestamptz>now()+interval'5 minutes' then raise exception 'Incomplete source manifest';end if;
 names:=array['customers','sites','vehicles','personnel','work_records','fuel_records','pending_fuel_records','fuel_tank_movements','expense_records','maintenance_records','cash_records','personnel_events','izin_kayitlari','puantaj_kayitlari','documents','slips','quotes','price_book','hakedis','cari_movements','contractors','aliases','audit_log','contracts','dump_sites','quarries','suppliers','payables','supplier_payments','bank_accounts','bank_movements','receivable_plans','settlement_allocations','purchase_orders','payroll_entries','service_plans','activities','expense_categories','daily_closings','instruments','inbox_messages','meter_readings','shift_assignments','custody_records','downtime_records','maintenance_parts','cost_allocations','bank_import_rows','stock_counts','dump_entries'];
 if (select count(distinct value->>'name') from jsonb_array_elements(m->'stores'))<>50 then raise exception 'Duplicate source store';end if;
 total:=0;for s in select value from jsonb_array_elements(m->'stores')loop
  if jsonb_typeof(s->'count')is distinct from'number' or not (s->>'name'=any(names)) or (s->>'count')::integer<0 or (s->>'count')::integer>1000000 or ((s->>'sha256')~'^[a-f0-9]{64}$')is not true then raise exception 'Invalid source store';end if;total:=total+(s->>'count')::bigint;
 end loop;
 if total<>(m->>'record_count')::bigint then raise exception 'Source record count differs';end if;
 if (select count(distinct value->>'id') from jsonb_array_elements(m->'files'))<>(m->>'file_count')::integer then raise exception 'Duplicate source file';end if;
 total:=0;for f in select value from jsonb_array_elements(m->'files')loop
  if jsonb_typeof(f->'bytes')is distinct from'number' or jsonb_typeof(f->'parts')is distinct from'number' or jsonb_typeof(f->'id')is distinct from'string' or jsonb_typeof(f->'metadata')is distinct from'object' or length(f->>'id') not between 1 and 200 or (f->>'bytes')::bigint<0 or ((f->>'sha256')~'^[a-f0-9]{64}$')is not true or (f->'metadata'->>'id')is distinct from(f->>'id') or (f->>'parts')::integer<>greatest(1,ceil((f->>'bytes')::numeric/196608)::integer) then raise exception 'Invalid source file';end if;total:=total+(f->>'bytes')::bigint;
 end loop;
 if total<>(m->>'file_bytes')::bigint or (m->>'record_bytes')::bigint<0 or (m->>'record_bytes')::bigint+total>134217728 then raise exception 'Source file bytes or capacity differs';end if;
 if pg_database_size(current_database())+2*((m->>'record_bytes')::bigint+total)+16777216>419430400 then raise exception 'Central copy needs a capacity review';end if;
 insert into solo_central.snapshots(id,channel,captured_at,manifest,manifest_text,manifest_sha256,source_set_sha256)values(p_id,ch,(m->>'captured_at')::timestamptz,m,p_manifest,p_hash,m->>'source_set_sha256');
 insert into solo_central.audit_events(snapshot_id,event)values(p_id,'staged');
 return jsonb_build_object('id',p_id,'status','loading','primary_ready',false);
end;$$;

create function solo_central.put_records(p_id uuid,p_rows jsonb)returns jsonb language plpgsql security invoker set search_path='' as $$
declare snap solo_central.snapshots%rowtype; r jsonb; expected jsonb; old solo_central.records%rowtype; added integer:=0;
begin
 select * into strict snap from solo_central.snapshots where id=p_id for update;
 if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)>100 or octet_length(p_rows::text)>2097152 then raise exception 'Invalid record batch';end if;
 for r in select value from jsonb_array_elements(p_rows) loop
  select value into expected from jsonb_array_elements(snap.manifest->'stores')where value->>'name'=r->>'store';
  if expected is null or jsonb_typeof((r->>'canonical_json')::jsonb)<>'object' or (r->>'canonical_json')::jsonb->>'id'<>r->>'id' or r->>'sha256'<>encode(sha256(convert_to(r->>'canonical_json','UTF8')),'hex')then raise exception 'Record does not match source';end if;
  select * into old from solo_central.records where snapshot_id=p_id and store_name=r->>'store' and entity_id=r->>'id';
  if found then if old.canonical_json<>r->>'canonical_json' or old.sha256<>r->>'sha256' then raise exception 'OP_CONFLICT: source record changed';end if;
  else
   if snap.status<>'loading' then raise exception 'Verified snapshot cannot grow';end if;
   if (select count(*)from solo_central.records where snapshot_id=p_id and store_name=r->>'store')>=(expected->>'count')::integer then raise exception 'Too many source records';end if;
   insert into solo_central.records(snapshot_id,store_name,entity_id,canonical_json,sha256)values(p_id,r->>'store',r->>'id',r->>'canonical_json',r->>'sha256');added:=added+1;
  end if;
 end loop;return jsonb_build_object('added',added,'replayed',added=0);
end;$$;

create function solo_central.put_file_chunk(p_id uuid,p_file text,p_part integer,p_base64 text,p_hash text)returns jsonb language plpgsql security invoker set search_path='' as $$
declare snap solo_central.snapshots%rowtype;f jsonb;b bytea;old solo_central.file_chunks%rowtype;expected integer;
begin
 select * into strict snap from solo_central.snapshots where id=p_id for update;
 select value into f from jsonb_array_elements(snap.manifest->'files')where value->>'id'=p_file;
 if (p_hash~'^[a-f0-9]{64}$')is not true or p_base64 is null or p_part is null or f is null or p_part<0 or p_part>=(f->>'parts')::integer or length(p_base64)>262144 then raise exception 'Invalid file part';end if;
 b:=decode(p_base64,'base64');expected:=least(196608,(f->>'bytes')::bigint-p_part::bigint*196608);
 if replace(encode(b,'base64'),E'\n','')<>p_base64 or octet_length(b)<>expected or encode(sha256(b),'hex')<>p_hash then raise exception 'File part checksum differs';end if;
 if snap.status='verified_readonly' then
  if substring((select content from solo_central.files where snapshot_id=p_id and file_id=p_file)from p_part*196608+1 for expected)is distinct from b then raise exception 'OP_CONFLICT: verified file differs';end if;return jsonb_build_object('replayed',true);
 end if;
 select * into old from solo_central.file_chunks where snapshot_id=p_id and file_id=p_file and part=p_part;
 if found then if old.content<>b then raise exception 'OP_CONFLICT: file part changed';end if;return jsonb_build_object('replayed',true);end if;
 insert into solo_central.file_chunks(snapshot_id,file_id,part,content,sha256)values(p_id,p_file,p_part,b,p_hash);return jsonb_build_object('replayed',false);
end;$$;

create function solo_central.snapshot_report(p_id uuid)returns jsonb language plpgsql security invoker set search_path='' as $$
declare snap solo_central.snapshots%rowtype;stores jsonb;files jsonb;
begin
 select * into strict snap from solo_central.snapshots where id=p_id;
 select jsonb_agg(jsonb_build_object('name',s.value->>'name','count',(select count(*)from solo_central.records r where r.snapshot_id=p_id and r.store_name=s.value->>'name'),'sha256',encode(sha256(convert_to('['||coalesce((select string_agg(r.canonical_json,','order by r.entity_id collate "C")from solo_central.records r where r.snapshot_id=p_id and r.store_name=s.value->>'name'),'')||']','UTF8')),'hex'))order by s.value->>'name')into stores from jsonb_array_elements(snap.manifest->'stores')s;
 select coalesce(jsonb_agg(jsonb_build_object('id',file_id,'bytes',octet_length(content),'sha256',encode(sha256(content),'hex'))order by file_id),'[]'::jsonb)into files from solo_central.files where snapshot_id=p_id;
 return jsonb_build_object('snapshot_id',p_id,'manifest_sha256',snap.manifest_sha256,'status',snap.status,'primary_ready',false,'captured_at',snap.captured_at,'stores',stores,'files',files);
end;$$;

create function solo_central.finalize_snapshot(p_id uuid)returns jsonb language plpgsql security invoker set search_path='' as $$
declare snap solo_central.snapshots%rowtype;s jsonb;f jsonb;b bytea;n bigint;digest text;previous_time timestamptz;previous_id uuid;
begin
 select channel into strict snap.channel from solo_central.snapshots where id=p_id;
 perform pg_advisory_xact_lock(hashtextextended(snap.channel::text,151));
 select * into strict snap from solo_central.snapshots where id=p_id for update;
 if snap.status='verified_readonly' then return solo_central.snapshot_report(p_id);end if;
 for s in select value from jsonb_array_elements(snap.manifest->'stores')loop
  select count(*),encode(sha256(convert_to('['||coalesce(string_agg(canonical_json,','order by entity_id collate "C"),'')||']','UTF8')),'hex')into n,digest from solo_central.records where snapshot_id=p_id and store_name=s->>'name';
  if n<>(s->>'count')::bigint or digest<>s->>'sha256' then raise exception 'Source store incomplete or changed: %',s->>'name';end if;
 end loop;
 if (select coalesce(sum(octet_length(canonical_json)),0)from solo_central.records where snapshot_id=p_id)<>(snap.manifest->>'record_bytes')::bigint then raise exception 'Source record bytes differ';end if;
 for f in select value from jsonb_array_elements(snap.manifest->'files')loop
  select count(*),string_agg(content,''::bytea order by part)into n,b from solo_central.file_chunks where snapshot_id=p_id and file_id=f->>'id';
  if n<>(f->>'parts')::integer or octet_length(b)<>(f->>'bytes')::bigint or encode(sha256(b),'hex')<>f->>'sha256' then raise exception 'Source file incomplete or changed';end if;
  insert into solo_central.files(snapshot_id,file_id,metadata,content,bytes,sha256)values(p_id,f->>'id',f->'metadata',b,octet_length(b),f->>'sha256');
 end loop;
 if (select count(*)from solo_central.files where snapshot_id=p_id)<>(snap.manifest->>'file_count')::integer or (select coalesce(sum(bytes),0)from solo_central.files where snapshot_id=p_id)<>(snap.manifest->>'file_bytes')::bigint then raise exception 'Unexpected source files';end if;
 select s.captured_at,s.id into previous_time,previous_id from solo_central.heads h join solo_central.snapshots s on s.id=h.snapshot_id where h.channel=snap.channel for update of h;
 if previous_time=snap.captured_at and previous_id<>p_id then raise exception 'Conflicting backups have the same capture time';end if;
 delete from solo_central.file_chunks where snapshot_id=p_id;
 update solo_central.snapshots set status='verified_readonly',verified_at=now()where id=p_id;
 if previous_time is null or snap.captured_at>previous_time then
  insert into solo_central.heads(channel,snapshot_id)values(snap.channel,p_id)on conflict(channel)do update set snapshot_id=excluded.snapshot_id;
 end if;
 insert into solo_central.audit_events(snapshot_id,event)values(p_id,'verified');
 return solo_central.snapshot_report(p_id);
end;$$;

alter table solo_central.snapshots enable row level security;
alter table solo_central.records enable row level security;
alter table solo_central.files enable row level security;
alter table solo_central.file_chunks enable row level security;
alter table solo_central.heads enable row level security;
alter table solo_central.audit_events enable row level security;
revoke all on all tables in schema solo_central from public,anon,authenticated;
revoke all on all sequences in schema solo_central from public,anon,authenticated;
revoke all on all functions in schema solo_central from public,anon,authenticated;
grant select,insert,update,delete on all tables in schema solo_central to service_role;
grant usage,select on all sequences in schema solo_central to service_role;
grant execute on all functions in schema solo_central to service_role;

revoke update,delete on solo_central.records,solo_central.files,solo_central.audit_events from service_role;
revoke delete on solo_central.snapshots,solo_central.heads from service_role;
