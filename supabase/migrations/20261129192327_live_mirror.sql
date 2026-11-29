-- Phone remains the single business writer. Live content is private, versioned and verified.
create table solo_central.mirror_heads(channel uuid primary key references solo_access.devices(channel),snapshot_id uuid not null references solo_central.snapshots(id),device_id text not null,revision bigint not null default 0 check(revision>=0),source_sha256 text not null,captured_at timestamptz not null,verified_at timestamptz not null default now(),enabled boolean not null default true,record_count integer not null,file_count integer not null);
create table solo_central.mirror_record_blobs(channel uuid not null references solo_central.mirror_heads(channel),sha256 text not null,canonical_json text not null,payload jsonb generated always as(canonical_json::jsonb)stored,primary key(channel,sha256),check(sha256=encode(sha256(convert_to(canonical_json,'UTF8')),'hex')),check(jsonb_typeof(canonical_json::jsonb)='object'));
create table solo_central.mirror_file_blobs(channel uuid not null references solo_central.mirror_heads(channel),sha256 text not null,content bytea not null,primary key(channel,sha256),check(sha256=encode(sha256(content),'hex')));
create table solo_central.mirror_rows(channel uuid not null,store_name text not null,entity_id text not null,sha256 text not null,primary key(channel,store_name,entity_id),foreign key(channel,sha256)references solo_central.mirror_record_blobs(channel,sha256));
create table solo_central.mirror_files(channel uuid not null,file_id text not null,sha256 text not null,metadata text not null,primary key(channel,file_id),foreign key(channel,sha256)references solo_central.mirror_file_blobs(channel,sha256),check(metadata::jsonb->>'id'=file_id));
create table solo_central.mirror_runs(channel uuid primary key references solo_central.mirror_heads(channel),id uuid not null unique,base_revision bigint not null,captured_at timestamptz not null,manifest jsonb not null,manifest_text text not null,source_sha256 text not null,created_at timestamptz not null default now(),check(manifest_text::jsonb=manifest),check(source_sha256=encode(sha256(convert_to(manifest_text,'UTF8')),'hex')));
create table solo_central.mirror_file_parts(channel uuid not null references solo_central.mirror_runs(channel)on delete cascade,run_id uuid not null,file_id text not null,part integer not null check(part>=0),content bytea not null,primary key(channel,file_id,part));
create table solo_central.mirror_events(channel uuid not null references solo_central.mirror_heads(channel),revision bigint not null,run_id uuid not null unique,created_at timestamptz not null default now(),changes jsonb not null,receipt jsonb not null,primary key(channel,revision));
do $grant$ declare n text;begin foreach n in array array['mirror_heads','mirror_record_blobs','mirror_file_blobs','mirror_rows','mirror_files','mirror_runs','mirror_file_parts','mirror_events']loop execute format('alter table solo_central.%I enable row level security',n);execute format('revoke all on solo_central.%I from public,anon,authenticated',n);execute format('grant select,insert on solo_central.%I to service_role',n);end loop;grant update on solo_central.mirror_heads,solo_central.mirror_rows,solo_central.mirror_files to service_role;grant delete on solo_central.mirror_runs to service_role;end;$grant$;

create function solo_central.mirror_report(p_channel uuid)returns jsonb language sql security invoker set search_path='' as $q$
 select jsonb_build_object('enabled',enabled,'revision',revision,'source_sha256',source_sha256,'captured_at',captured_at,'verified_at',verified_at,'record_count',record_count,'file_count',file_count,'primary_ready',false)from solo_central.mirror_heads where channel=p_channel;
$q$;
revoke all on function solo_central.mirror_report(uuid)from public,anon,authenticated;
grant execute on function solo_central.mirror_report(uuid)to service_role;

-- Owner-only initialization; no device or public role may seed or replace the baseline.
create function solo_central.seed_mirror(p_snapshot uuid,p_manifest text,p_hash text,p_settings jsonb)returns jsonb language plpgsql security invoker set search_path='' as $$
declare s solo_central.snapshots%rowtype;m jsonb:=p_manifest::jsonb;v_row jsonb;
begin
 select * into strict s from solo_central.snapshots where id=p_snapshot and status='verified_readonly';
 if exists(select 1 from solo_central.mirror_heads where channel=s.channel)then raise exception'Mirror already initialized';end if;
 if m->>'format'<>'SAHAPRO_LIVE_MIRROR_V1' or m->>'device_id' is distinct from s.manifest->>'source_device_id' or p_hash<>encode(sha256(convert_to(p_manifest,'UTF8')),'hex')then raise exception'Invalid seed';end if;
 insert into solo_central.mirror_heads(channel,snapshot_id,device_id,source_sha256,captured_at,record_count,file_count)values(s.channel,s.id,m->>'device_id',p_hash,s.captured_at,jsonb_array_length(m->'records'),jsonb_array_length(m->'files'));
 insert into solo_central.mirror_record_blobs(channel,sha256,canonical_json)select s.channel,sha256,canonical_json from solo_central.records where snapshot_id=s.id on conflict do nothing;
 for v_row in select value from jsonb_array_elements(p_settings)loop
  if v_row->>'sha256'<>encode(sha256(convert_to(v_row->>'canonical_json','UTF8')),'hex')then raise exception'Invalid settings seed';end if;
  insert into solo_central.mirror_record_blobs(channel,sha256,canonical_json)values(s.channel,v_row->>'sha256',v_row->>'canonical_json')on conflict do nothing;
 end loop;
 insert into solo_central.mirror_rows(channel,store_name,entity_id,sha256)select s.channel,r->>'store',r->>'id',r->>'sha256'from jsonb_array_elements(m->'records')r;
 if exists(select 1 from solo_central.mirror_rows a join solo_central.mirror_record_blobs b using(channel,sha256)where a.channel=s.channel and b.payload->>'id'<>a.entity_id)then raise exception'Invalid seed identity';end if;
 if exists(select 1 from solo_central.records src where src.snapshot_id=s.id and not exists(select 1 from solo_central.mirror_rows dst where dst.channel=s.channel and dst.store_name=src.store_name and dst.entity_id=src.entity_id and dst.sha256=src.sha256))then raise exception'Changed seed records';end if;
 if (select count(*)from solo_central.mirror_rows where channel=s.channel and store_name<>'business_settings')<>(s.manifest->>'record_count')::integer then raise exception'Incomplete seed records';end if;
 insert into solo_central.mirror_file_blobs(channel,sha256,content)select s.channel,sha256,content from solo_central.files where snapshot_id=s.id on conflict do nothing;
 insert into solo_central.mirror_files(channel,file_id,sha256,metadata)select s.channel,f->>'id',f->>'sha256',f->>'metadata'from jsonb_array_elements(m->'files')f;
 if exists(select 1 from solo_central.files src where src.snapshot_id=s.id and not exists(select 1 from solo_central.mirror_files dst where dst.channel=s.channel and dst.file_id=src.file_id and dst.sha256=src.sha256 and dst.metadata::jsonb=src.metadata))then raise exception'Changed seed files';end if;
 if (select count(*)from solo_central.mirror_files where channel=s.channel)<>(s.manifest->>'file_count')::integer then raise exception'Incomplete seed files';end if;
 return solo_central.mirror_report(s.channel);
end;$$;
revoke all on function solo_central.seed_mirror(uuid,text,text,jsonb)from public,anon,authenticated,service_role;

create function public.solo_live_mirror(p_channel uuid,p_token_hash text,p_action text,p_data jsonb default '{}'::jsonb)returns jsonb language plpgsql security invoker set search_path='' as $$
declare h solo_central.mirror_heads%rowtype;run solo_central.mirror_runs%rowtype;m jsonb;v_row jsonb;v_file jsonb;v_id uuid;old text;bytes bytea;part_id integer;n integer;needed_rows jsonb;needed_files jsonb;changes jsonb;receipt jsonb;names text[]:=array['customers','sites','vehicles','personnel','work_records','fuel_records','pending_fuel_records','fuel_tank_movements','expense_records','maintenance_records','cash_records','personnel_events','izin_kayitlari','puantaj_kayitlari','documents','slips','quotes','price_book','hakedis','cari_movements','contractors','aliases','audit_log','contracts','dump_sites','quarries','suppliers','payables','supplier_payments','bank_accounts','bank_movements','receivable_plans','settlement_allocations','purchase_orders','payroll_entries','service_plans','activities','expense_categories','daily_closings','instruments','inbox_messages','meter_readings','shift_assignments','custody_records','downtime_records','maintenance_parts','cost_allocations','bank_import_rows','stock_counts','dump_entries']||array['business_settings'];settings text[]:=array['company_profile','crane_first_hour','crane_next_hour','fuel_ref_price','kdv_default','seq_hakedis','seq_slip','vehicle_types_v1','yard_settings'];
begin
 if not exists(select 1 from solo_access.devices where channel=p_channel and token_hash=p_token_hash and enabled and expires_at>now())then raise exception using errcode='28000',message='Access denied';end if;
 select * into h from solo_central.mirror_heads where channel=p_channel for update;
 if not found or not h.enabled then if p_action='status'then return jsonb_build_object('enabled',false);else raise exception'Mirror unavailable';end if;end if;
 if jsonb_typeof(p_data)is distinct from'object' or p_action not in('status','begin','records','file','finish')then raise exception'Invalid action';end if;
 if p_action='status'then if p_data<>'{}'::jsonb then raise exception'Invalid data';end if;return solo_central.mirror_report(p_channel);end if;
 v_id:=(p_data->>'id')::uuid;
 if v_id is null then raise exception'Invalid run';end if;
 if p_action='finish'and (select count(*)from jsonb_object_keys(p_data))=1 then select e.receipt into receipt from solo_central.mirror_events e where e.channel=p_channel and e.run_id=v_id;if found then return receipt;end if;end if;
 if p_action='begin'then
  if (select count(*)from jsonb_object_keys(p_data))<>5 or jsonb_typeof(p_data->'base_revision')is distinct from'number' or jsonb_typeof(p_data->'manifest')is distinct from'string' or octet_length(p_data->>'manifest')>800000 or (p_data->>'base_revision')::bigint<>h.revision or (p_data->>'sha256')is distinct from encode(sha256(convert_to(p_data->>'manifest','UTF8')),'hex')then raise exception'OP_CONFLICT';end if;
  m:=(p_data->>'manifest')::jsonb;
  if (select count(*)from jsonb_object_keys(m))<>5 or m->>'format' is distinct from'SAHAPRO_LIVE_MIRROR_V1' or m->>'device_id' is distinct from h.device_id or jsonb_typeof(m->'stores')is distinct from'array' or jsonb_array_length(m->'stores')<>51 or (select array_agg(value order by value)from jsonb_array_elements_text(m->'stores')) is distinct from(select array_agg(v order by v)from unnest(names)v) or jsonb_typeof(m->'records')is distinct from'array' or jsonb_array_length(m->'records')>10000 or jsonb_typeof(m->'files')is distinct from'array' or jsonb_array_length(m->'files')>500 or (p_data->>'captured_at')::timestamptz<h.captured_at or (p_data->>'captured_at')::timestamptz>now()+interval'5 minutes' then raise exception'Invalid source';end if;
  if (select count(distinct (value->>'store',value->>'id'))from jsonb_array_elements(m->'records'))<>jsonb_array_length(m->'records')or(select count(distinct value->>'id')from jsonb_array_elements(m->'files'))<>jsonb_array_length(m->'files')then raise exception'Duplicate identity';end if;
  for v_row in select value from jsonb_array_elements(m->'records')loop
   if (select count(*)from jsonb_object_keys(v_row))<>3 or not(v_row->>'store'=any(names)) or length(v_row->>'id')not between 1 and 200 or (v_row->>'id')~'[[:cntrl:]]' or ((v_row->>'sha256')~'^[a-f0-9]{64}$')is not true or v_row->>'store'='business_settings'and not(v_row->>'id'=any(settings))then raise exception'Invalid record';end if;
  end loop;
  if exists(select 1 from solo_central.mirror_rows a where a.channel=p_channel and not exists(select 1 from jsonb_array_elements(m->'records')r where r->>'store'=a.store_name and r->>'id'=a.entity_id))or exists(select 1 from solo_central.mirror_files a where a.channel=p_channel and not exists(select 1 from jsonb_array_elements(m->'files')f where f->>'id'=a.file_id))then raise exception'Source removal requires review';end if;
  for v_file in select value from jsonb_array_elements(m->'files')loop
   if (select count(*)from jsonb_object_keys(v_file))<>4 or length(v_file->>'id')not between 1 and 200 or ((v_file->>'sha256')~'^[a-f0-9]{64}$')is not true or jsonb_typeof(v_file->'bytes')is distinct from'number' or (v_file->>'bytes')::bigint not between 0 and 67108864 or jsonb_typeof(v_file->'metadata')is distinct from'string' or (v_file->>'metadata')::jsonb->>'id'is distinct from v_file->>'id' or ((v_file->>'metadata')::jsonb->>'size')::bigint is distinct from(v_file->>'bytes')::bigint then raise exception'Invalid file';end if;
  end loop;
  if (select coalesce(sum((f->>'bytes')::bigint),0)from jsonb_array_elements(m->'files')f)>134217728 or pg_database_size(current_database())+16777216+(select 2*coalesce(sum((f->>'bytes')::bigint),0)from jsonb_array_elements(m->'files')f where not exists(select 1 from solo_central.mirror_file_blobs b where b.channel=p_channel and b.sha256=f->>'sha256'))>419430400 then raise exception'Capacity unavailable';end if;
  select * into run from solo_central.mirror_runs where channel=p_channel;
  if found and run.id=v_id then if run.manifest_text<>p_data->>'manifest'or run.base_revision<>h.revision or run.captured_at<>(p_data->>'captured_at')::timestamptz then raise exception'OP_CONFLICT';end if;
  else delete from solo_central.mirror_runs where channel=p_channel;insert into solo_central.mirror_runs(channel,id,base_revision,captured_at,manifest,manifest_text,source_sha256)values(p_channel,v_id,h.revision,(p_data->>'captured_at')::timestamptz,m,p_data->>'manifest',p_data->>'sha256');end if;
  select coalesce(jsonb_agg(jsonb_build_array(r->>'store',r->>'id')),'[]'::jsonb)into needed_rows from jsonb_array_elements(m->'records')r where not exists(select 1 from solo_central.mirror_record_blobs b where b.channel=p_channel and b.sha256=r->>'sha256');
  select coalesce(jsonb_agg(f->>'id'),'[]'::jsonb)into needed_files from jsonb_array_elements(m->'files')f where not exists(select 1 from solo_central.mirror_file_blobs b where b.channel=p_channel and b.sha256=f->>'sha256');
  return jsonb_build_object('id',v_id,'records',needed_rows,'files',needed_files);
 end if;
 select * into run from solo_central.mirror_runs where channel=p_channel and mirror_runs.id=v_id;
 if not found or run.base_revision<>h.revision then raise exception'OP_CONFLICT';end if;m:=run.manifest;
 if p_action='records'then
  if (select count(*)from jsonb_object_keys(p_data))<>2 or jsonb_typeof(p_data->'rows')is distinct from'array' or jsonb_array_length(p_data->'rows')not between 1 and 50 or octet_length(p_data::text)>1000000 then raise exception'Invalid record batch';end if;
  for v_row in select value from jsonb_array_elements(p_data->'rows')loop
   if (select count(*)from jsonb_object_keys(v_row))<>4 or jsonb_typeof(v_row->'canonical_json')is distinct from'string' or octet_length(v_row->>'canonical_json')>600000 or jsonb_typeof((v_row->>'canonical_json')::jsonb)is distinct from'object' or (v_row->>'canonical_json')::jsonb->>'id'is distinct from v_row->>'id' or (v_row->>'sha256')is distinct from encode(sha256(convert_to(v_row->>'canonical_json','UTF8')),'hex') or not exists(select 1 from jsonb_array_elements(m->'records')a where a->>'store'=v_row->>'store'and a->>'id'=v_row->>'id'and a->>'sha256'=v_row->>'sha256') then raise exception'Invalid record';end if;
   if pg_database_size(current_database())+1048576>419430400 then raise exception'Capacity unavailable';end if;
   insert into solo_central.mirror_record_blobs(channel,sha256,canonical_json)values(p_channel,v_row->>'sha256',v_row->>'canonical_json')on conflict do nothing;
  end loop;return jsonb_build_object('accepted',jsonb_array_length(p_data->'rows'));
 elsif p_action='file'then
  if (select count(*)from jsonb_object_keys(p_data))<>5 or length(p_data->>'base64')>262144 or jsonb_typeof(p_data->'part')is distinct from'number' then raise exception'Invalid part';end if;
  select value into v_file from jsonb_array_elements(m->'files')where value->>'id'=p_data->>'file_id';part_id:=(p_data->>'part')::integer;
  if v_file is null or part_id<0 or part_id>=greatest(1,ceil((v_file->>'bytes')::numeric/196608)::integer)then raise exception'Invalid part';end if;
  bytes:=decode(p_data->>'base64','base64');
  if replace(encode(bytes,'base64'),E'\n','')is distinct from p_data->>'base64' or octet_length(bytes)<>least(196608,(v_file->>'bytes')::integer-part_id*196608)or encode(sha256(bytes),'hex')is distinct from p_data->>'sha256'then raise exception'Checksum differs';end if;
  select encode(sha256(content),'hex')into old from solo_central.mirror_file_parts where channel=p_channel and file_id=p_data->>'file_id'and part=part_id;
  if found then if old<>p_data->>'sha256'then raise exception'OP_CONFLICT';end if;else if pg_database_size(current_database())+1048576>419430400 then raise exception'Capacity unavailable';end if;insert into solo_central.mirror_file_parts(channel,run_id,file_id,part,content)values(p_channel,v_id,p_data->>'file_id',part_id,bytes);end if;return jsonb_build_object('accepted',part_id);
 elsif p_action<>'finish' or (select count(*)from jsonb_object_keys(p_data))<>1 then raise exception'Invalid action';end if;
 if exists(select 1 from jsonb_array_elements(m->'records')r where not exists(select 1 from solo_central.mirror_record_blobs b where b.channel=p_channel and b.sha256=r->>'sha256'and b.payload->>'id'=r->>'id'))then raise exception'Incomplete records';end if;
 for v_file in select value from jsonb_array_elements(m->'files')loop
  if not exists(select 1 from solo_central.mirror_file_blobs where channel=p_channel and sha256=v_file->>'sha256')then
   select count(*),string_agg(content,''::bytea order by part)into n,bytes from solo_central.mirror_file_parts where channel=p_channel and run_id=v_id and file_id=v_file->>'id';
   if n<>greatest(1,ceil((v_file->>'bytes')::numeric/196608)::integer)or octet_length(bytes)<>(v_file->>'bytes')::integer or encode(sha256(bytes),'hex')<>v_file->>'sha256'then raise exception'Incomplete file';end if;
   insert into solo_central.mirror_file_blobs(channel,sha256,content)values(p_channel,v_file->>'sha256',bytes)on conflict do nothing;
  end if;
  if (select octet_length(content)from solo_central.mirror_file_blobs where channel=p_channel and sha256=v_file->>'sha256')<>(v_file->>'bytes')::integer then raise exception'Checksum differs';end if;
 end loop;
 select jsonb_build_object('records',coalesce((select jsonb_agg(jsonb_build_object('store',r->>'store','id',r->>'id','before',a.sha256,'after',r->>'sha256'))from jsonb_array_elements(m->'records')r left join solo_central.mirror_rows a on a.channel=p_channel and a.store_name=r->>'store'and a.entity_id=r->>'id'where a.sha256 is distinct from r->>'sha256'),'[]'::jsonb),'files',coalesce((select jsonb_agg(jsonb_build_object('id',f->>'id','before',a.sha256,'before_metadata',a.metadata,'after',f->>'sha256','after_metadata',f->>'metadata'))from jsonb_array_elements(m->'files')f left join solo_central.mirror_files a on a.channel=p_channel and a.file_id=f->>'id'where a.sha256 is distinct from f->>'sha256'or a.metadata is distinct from f->>'metadata'),'[]'::jsonb))into changes;
 insert into solo_central.mirror_rows(channel,store_name,entity_id,sha256)select p_channel,r->>'store',r->>'id',r->>'sha256'from jsonb_array_elements(m->'records')r on conflict(channel,store_name,entity_id)do update set sha256=excluded.sha256;
 insert into solo_central.mirror_files(channel,file_id,sha256,metadata)select p_channel,f->>'id',f->>'sha256',f->>'metadata'from jsonb_array_elements(m->'files')f on conflict(channel,file_id)do update set sha256=excluded.sha256,metadata=excluded.metadata;
 update solo_central.mirror_heads set revision=revision+1,source_sha256=run.source_sha256,captured_at=run.captured_at,verified_at=now(),record_count=jsonb_array_length(m->'records'),file_count=jsonb_array_length(m->'files')where channel=p_channel;
 receipt:=solo_central.mirror_report(p_channel);insert into solo_central.mirror_events(channel,revision,run_id,changes,receipt)values(p_channel,h.revision+1,v_id,changes,receipt);delete from solo_central.mirror_runs where channel=p_channel;return receipt;
end;$$;
revoke all on function public.solo_live_mirror(uuid,text,text,jsonb)from public,anon,authenticated;
grant execute on function public.solo_live_mirror(uuid,text,text,jsonb)to service_role;
