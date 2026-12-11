-- DRAFT ONLY: apply in disposable PostgreSQL. Not a production migration.
-- Owner-only, narrowly scoped approval. No business writes and no cursor update.
create table solo_central.mirror_recovery_grants (
 id uuid primary key,
 channel uuid not null references solo_central.mirror_heads(channel),
 device_id text not null,
 cursor_revision bigint not null check(cursor_revision>=0),
 cursor_hash text not null check(cursor_hash~'^[a-f0-9]{64}$'),
 head_revision bigint not null check(head_revision>cursor_revision),
 head_hash text not null check(head_hash~'^[a-f0-9]{64}$'),
 phone_hash text not null check(phone_hash~'^[a-f0-9]{64}$'),
 reviewed_diff_hash text not null check(reviewed_diff_hash~'^[a-f0-9]{64}$'),
 approved_at timestamptz not null default now(),
 expires_at timestamptz not null,
 run_id uuid unique,
 used_at timestamptz,
 cancelled_at timestamptz,
 cancelled_run uuid,
 check(expires_at>approved_at and expires_at<=approved_at+interval '15 minutes'),
 check((run_id is null)=(used_at is null)),
 check((cancelled_run is null)=(cancelled_at is null))
);
alter table solo_central.mirror_recovery_grants enable row level security;
revoke all on solo_central.mirror_recovery_grants from public,anon,authenticated,service_role;
grant select on solo_central.mirror_recovery_grants to service_role;
grant update(run_id,used_at,cancelled_at,cancelled_run) on solo_central.mirror_recovery_grants to service_role;

-- Only this wrapper is a new callable operation; old RPC remains unchanged.
-- Grant creation must be performed by a trusted owner-authorized workflow after
-- an exact preflight and explicit local review. The service role cannot mint grants.
create function public.solo_mirror_recovery_begin(p_channel uuid,p_token_hash text,p_action text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare h solo_central.mirror_heads%rowtype; g solo_central.mirror_recovery_grants%rowtype; v_run uuid; v_grant uuid; v_manifest jsonb; v_begin jsonb; v_result jsonb;
begin
 if not exists(select 1 from solo_access.devices d where d.channel=p_channel and d.token_hash=p_token_hash and d.enabled and d.expires_at>clock_timestamp()) then raise exception using errcode='28000',message='Access denied';end if;
 if p_action is distinct from 'recovery_begin' or jsonb_typeof(p_data) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_data))<>3 or jsonb_typeof(p_data->'begin') is distinct from 'object' or jsonb_typeof(p_data->'grant_id') is distinct from 'string' or jsonb_typeof(p_data->'reviewed_diff_hash') is distinct from 'string' then raise exception 'RECOVERY_INVALID';end if;
 v_grant:=(p_data->>'grant_id')::uuid; v_begin:=p_data->'begin'; v_run:=(v_begin->>'id')::uuid; v_manifest:=(v_begin->>'manifest')::jsonb;
 if v_grant is null or v_run is null then raise exception 'RECOVERY_INVALID';end if;
 -- Same lock ordering as the existing mirror RPC, so a competing publication cannot race.
 select * into h from solo_central.mirror_heads where channel=p_channel for update;
 if not found or not h.enabled then raise exception 'Mirror unavailable';end if;
 select * into g from solo_central.mirror_recovery_grants where id=v_grant and channel=p_channel for update;
 if not found or g.cancelled_at is not null or g.expires_at<=clock_timestamp() or g.approved_at>clock_timestamp() or g.device_id is distinct from h.device_id or g.head_revision is distinct from h.revision or g.head_hash is distinct from h.source_sha256 or g.phone_hash is distinct from (v_begin->>'sha256') or g.phone_hash is distinct from encode(sha256(convert_to(v_begin->>'manifest','UTF8')),'hex') or g.reviewed_diff_hash is distinct from (p_data->>'reviewed_diff_hash') or g.device_id is distinct from (v_manifest->>'device_id') or g.head_revision is distinct from (v_begin->>'base_revision')::bigint or (g.run_id is not null and g.run_id<>v_run) then raise exception 'RECOVERY_CONFLICT';end if;
 if not exists(select 1 from solo_central.mirror_events e where e.channel=p_channel and e.revision=g.cursor_revision and e.receipt->>'source_sha256'=g.cursor_hash) then raise exception 'RECOVERY_LINEAGE';end if;
 -- Never resurrect a superseded in-flight run, even when a grant was used.
 if g.run_id is not null and not exists(select 1 from solo_central.mirror_runs m where m.channel=p_channel and m.id=v_run and m.source_sha256=g.phone_hash) then raise exception 'RECOVERY_CONFLICT';end if;
 -- Existing begin checks retain source identity, complete manifest, removal/capacity,
 -- revision/hash validation and immutable contents. Failed begin rolls back grant use.
 v_result:=public.solo_live_mirror(p_channel,p_token_hash,'begin',v_begin);
 update solo_central.mirror_recovery_grants set run_id=v_run,used_at=coalesce(used_at,clock_timestamp()) where id=g.id;
 return v_result;
end;$$;
revoke all on function public.solo_mirror_recovery_begin(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.solo_mirror_recovery_begin(uuid,text,text,jsonb) to service_role;

-- Read-only proof for a particular committed run. One statement binds the
-- authorized device, head, event and optional consumed grant in the same MVCC snapshot.
create function public.solo_mirror_receipt(p_channel uuid,p_token_hash text,p_action text,p_data jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare v_run uuid; v_result jsonb;
begin
 if p_action is distinct from 'receipt' or jsonb_typeof(p_data) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_data))<>1 or jsonb_typeof(p_data->'run_id') is distinct from 'string' then raise exception 'RECOVERY_INVALID';end if;
 v_run:=(p_data->>'run_id')::uuid;
 if v_run is null then raise exception 'RECOVERY_INVALID';end if;
 select jsonb_build_object('run_id',e.run_id,'revision',e.revision,'source_sha256',e.receipt->>'source_sha256','record_count',e.receipt->'record_count','file_count',e.receipt->'file_count','head',jsonb_build_object('enabled',h.enabled,'revision',h.revision,'source_sha256',h.source_sha256,'record_count',h.record_count,'file_count',h.file_count),'recovery',case when g.id is null then null else jsonb_build_object('grant_id',g.id,'cursor_revision',g.cursor_revision,'cursor_hash',g.cursor_hash,'head_revision',g.head_revision,'head_hash',g.head_hash,'phone_hash',g.phone_hash,'reviewed_diff_hash',g.reviewed_diff_hash) end)
 into v_result from solo_access.devices d join solo_central.mirror_heads h using(channel)
 join solo_central.mirror_events e on e.channel=h.channel and e.run_id=v_run
 left join solo_central.mirror_recovery_grants g on g.channel=h.channel and g.run_id=e.run_id and g.used_at is not null
 where d.channel=p_channel and d.token_hash=p_token_hash and d.enabled and d.expires_at>statement_timestamp() and h.enabled;
 if v_result is null then raise exception using errcode='28000',message='Receipt unavailable or access denied';end if;
 return v_result;
end;$$;
revoke all on function public.solo_mirror_receipt(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.solo_mirror_receipt(uuid,text,text,jsonb) to service_role;

-- Recompute review on the server from the exact submitted manifest and current
-- verified indices. No plaintext business rows or file bytes returned by this RPC.
create function solo_central.recovery_review(p_channel uuid,p_data jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare h solo_central.mirror_heads%rowtype; m jsonb; cr bigint; ch text; ph text; dif jsonb; rec jsonb; fil jsonb; blocked boolean; names text[]:=array['customers','sites','vehicles','personnel','work_records','fuel_records','pending_fuel_records','fuel_tank_movements','expense_records','maintenance_records','cash_records','personnel_events','izin_kayitlari','puantaj_kayitlari','documents','slips','quotes','price_book','hakedis','cari_movements','contractors','aliases','audit_log','contracts','dump_sites','quarries','suppliers','payables','supplier_payments','bank_accounts','bank_movements','receivable_plans','settlement_allocations','purchase_orders','payroll_entries','service_plans','activities','expense_categories','daily_closings','instruments','inbox_messages','meter_readings','shift_assignments','custody_records','downtime_records','maintenance_parts','cost_allocations','bank_import_rows','stock_counts','dump_entries']||array['business_settings']; settings text[]:=array['company_profile','crane_first_hour','crane_next_hour','fuel_ref_price','kdv_default','seq_hakedis','seq_slip','vehicle_types_v1','yard_settings'];
begin
 if jsonb_typeof(p_data) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_data))<>4 or jsonb_typeof(p_data->'manifest') is distinct from 'string' or octet_length(p_data->>'manifest')>800000 or jsonb_typeof(p_data->'cursor_revision') is distinct from 'number' or (p_data->>'cursor_hash') !~ '^[a-f0-9]{64}$' or (p_data->>'sha256') !~ '^[a-f0-9]{64}$' then raise exception 'RECOVERY_INVALID'; end if;
 cr:=(p_data->>'cursor_revision')::bigint;ch:=p_data->>'cursor_hash';ph:=p_data->>'sha256';m:=(p_data->>'manifest')::jsonb;
 if ph is distinct from encode(sha256(convert_to(p_data->>'manifest','UTF8')),'hex') then raise exception 'RECOVERY_CONFLICT';end if;
 select * into h from solo_central.mirror_heads where channel=p_channel and enabled;
 if not found or not exists(select 1 from solo_access.devices where channel=p_channel and enabled and expires_at>statement_timestamp()) then raise exception 'Mirror unavailable';end if;
 if cr is null or cr<1 or cr>=h.revision or not exists(select 1 from solo_central.mirror_events e where e.channel=p_channel and e.revision=cr and e.receipt->>'source_sha256'=ch) then raise exception 'RECOVERY_LINEAGE';end if;
 if jsonb_typeof(m) is distinct from 'object' or (select count(*) from jsonb_object_keys(m))<>5 or m->>'format' is distinct from 'SAHAPRO_LIVE_MIRROR_V1' or m->>'device_id' is distinct from h.device_id or jsonb_typeof(m->'stores') is distinct from 'array' or jsonb_array_length(m->'stores')<>51 or (select array_agg(value order by value) from jsonb_array_elements_text(m->'stores')) is distinct from (select array_agg(v order by v) from unnest(names)v) or jsonb_typeof(m->'records') is distinct from 'array' or jsonb_array_length(m->'records')>10000 or jsonb_typeof(m->'files') is distinct from 'array' or jsonb_array_length(m->'files')>500 then raise exception 'RECOVERY_INVALID';end if;
 if exists(select 1 from jsonb_array_elements(m->'records') x where jsonb_typeof(x) is distinct from 'object' or (select count(*) from jsonb_object_keys(x))<>3 or (x->>'store'=any(names)) is not true or (x->>'store'='business_settings' and (x->>'id'=any(settings)) is not true) or length(x->>'id') not between 1 and 200 or x->>'id' is null or (x->>'sha256'~'^[a-f0-9]{64}$') is not true)
 or exists(select 1 from jsonb_array_elements(m->'files') x where jsonb_typeof(x) is distinct from 'object' or (select count(*) from jsonb_object_keys(x))<>4 or x->>'id' is null or length(x->>'id') not between 1 and 200 or (x->>'sha256'~'^[a-f0-9]{64}$') is not true or jsonb_typeof(x->'metadata') is distinct from 'string' or jsonb_typeof(x->'bytes') is distinct from 'number' or (x->>'bytes')::bigint not between 0 and 67108864 or (x->>'metadata')::jsonb->>'id' is distinct from x->>'id' or ((x->>'metadata')::jsonb->>'size')::bigint is distinct from (x->>'bytes')::bigint) then raise exception 'RECOVERY_INVALID';end if;
 if (select coalesce(sum((x->>'bytes')::bigint),0) from jsonb_array_elements(m->'files') x)>134217728 then raise exception 'Capacity unavailable';end if;
 if (select count(distinct (x->>'store',x->>'id')) from jsonb_array_elements(m->'records') x)<>jsonb_array_length(m->'records') or (select count(distinct x->>'id') from jsonb_array_elements(m->'files') x)<>jsonb_array_length(m->'files') then raise exception 'RECOVERY_INVALID';end if;
 with p as(select x->>'store' s,x->>'id' id,x->>'sha256' sha from jsonb_array_elements(m->'records') x),
 c as(select store_name s,entity_id id,sha256 sha from solo_central.mirror_rows where channel=p_channel),
 d as(select coalesce(c.s,p.s) s,coalesce(c.id,p.id) id,c.sha old,p.sha new from c full join p using(s,id))
 select jsonb_build_object('added',coalesce(jsonb_agg(jsonb_build_array(s,id)::text order by s,id) filter(where old is null),'[]'::jsonb),'missing',coalesce(jsonb_agg(jsonb_build_array(s,id)::text order by s,id) filter(where new is null),'[]'::jsonb),'changed',coalesce(jsonb_agg(jsonb_build_object('key',jsonb_build_array(s,id)::text,'before',old,'after',new) order by s,id) filter(where old is not null and new is not null and old<>new),'[]'::jsonb)) into rec from d;
 with p as(select x->>'id' id,x->>'sha256' sha,x->>'metadata' meta,(x->>'bytes')::bigint bytes from jsonb_array_elements(m->'files') x),
 c as(select f.file_id id,f.sha256 sha,f.metadata meta,octet_length(b.content)::bigint bytes from solo_central.mirror_files f join solo_central.mirror_file_blobs b using(channel,sha256) where f.channel=p_channel),
 d as(select coalesce(c.id,p.id) id,c.sha old,p.sha new,c.meta om,p.meta nm,c.bytes ob,p.bytes nb from c full join p using(id))
 select jsonb_build_object('added',coalesce(jsonb_agg(id order by id) filter(where old is null),'[]'::jsonb),'missing',coalesce(jsonb_agg(id order by id) filter(where new is null),'[]'::jsonb),'changed',coalesce(jsonb_agg(jsonb_build_object('key',id,'before',old,'after',new,'before_metadata',encode(sha256(convert_to(om,'UTF8')),'hex'),'after_metadata',encode(sha256(convert_to(nm,'UTF8')),'hex'),'before_bytes',ob,'after_bytes',nb) order by id) filter(where old is not null and new is not null and (old<>new or om<>nm or ob<>nb)),'[]'::jsonb)) into fil from d;
 dif:=jsonb_build_object('records',rec,'files',fil);blocked:=jsonb_array_length(rec->'missing')>0 or jsonb_array_length(fil->'missing')>0;
 return dif||jsonb_build_object('diff_hash',encode(sha256(convert_to(dif::text,'UTF8')),'hex'),'status',case when blocked then 'BLOCKED_SOURCE_REMOVAL' else 'OWNER_REVIEW_REQUIRED' end,'primary_ready',false,'can_write',false,'from_revision',cr,'base_revision',h.revision,'base_sha256',h.source_sha256,'phone_sha256',ph);
end;$$;
revoke all on function solo_central.recovery_review(uuid,jsonb) from public,anon,authenticated;
grant execute on function solo_central.recovery_review(uuid,jsonb) to service_role;

create function public.solo_mirror_recovery_review(p_channel uuid,p_token_hash text,p_action text,p_data jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if p_action is distinct from 'recovery_review' then raise exception 'RECOVERY_INVALID';end if;
 if not exists(select 1 from solo_access.devices where channel=p_channel and token_hash=p_token_hash and enabled and expires_at>statement_timestamp()) then raise exception using errcode='28000',message='Access denied';end if;
 return solo_central.recovery_review(p_channel,p_data);
end;$$;
revoke all on function public.solo_mirror_recovery_review(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.solo_mirror_recovery_review(uuid,text,text,jsonb) to service_role;

-- Trusted owner DB connection only. The caller must independently review exact
-- business changes and obtain explicit local approval. A phone bearer cannot mint.
create function solo_central.issue_recovery_grant(p_channel uuid,p_data jsonb,p_review_hash text,p_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare h solo_central.mirror_heads%rowtype;v jsonb;g solo_central.mirror_recovery_grants%rowtype;
begin
 select * into h from solo_central.mirror_heads where channel=p_channel and enabled for update;
 if not found then raise exception 'Mirror unavailable';end if;
 v:=solo_central.recovery_review(p_channel,p_data);
 if v->>'status' is distinct from 'OWNER_REVIEW_REQUIRED' or v->>'diff_hash' is distinct from p_review_hash or p_id is null then raise exception 'RECOVERY_CONFLICT';end if;
 insert into solo_central.mirror_recovery_grants(id,channel,device_id,cursor_revision,cursor_hash,head_revision,head_hash,phone_hash,reviewed_diff_hash,expires_at)
 values(p_id,p_channel,h.device_id,(p_data->>'cursor_revision')::bigint,p_data->>'cursor_hash',h.revision,h.source_sha256,p_data->>'sha256',p_review_hash,now()+interval '15 minutes') returning * into g;
 return to_jsonb(g)-'used_at'-'run_id'-'cancelled_at'-'cancelled_run';
end;$$;
revoke all on function solo_central.issue_recovery_grant(uuid,jsonb,text,uuid) from public,anon,authenticated,service_role;

-- The paired phone can retrieve a grant issued for exactly its current reviewed
-- source, but cannot create or broaden it. Do not disclose another channel.
create function public.solo_mirror_recovery_grant(p_channel uuid,p_token_hash text,p_action text,p_data jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare h solo_central.mirror_heads%rowtype;g solo_central.mirror_recovery_grants%rowtype;
begin
 if p_action is distinct from 'recovery_grant' or jsonb_typeof(p_data) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_data))<>5 or jsonb_typeof(p_data->'cursor_revision') is distinct from 'number' or jsonb_typeof(p_data->'head_revision') is distinct from 'number' or (p_data->>'cursor_hash'~'^[a-f0-9]{64}$') is not true or (p_data->>'phone_hash'~'^[a-f0-9]{64}$') is not true or (p_data->>'reviewed_diff_hash'~'^[a-f0-9]{64}$') is not true then raise exception 'RECOVERY_INVALID';end if;
 if not exists(select 1 from solo_access.devices where channel=p_channel and token_hash=p_token_hash and enabled and expires_at>statement_timestamp()) then raise exception using errcode='28000',message='Access denied';end if;
 select * into h from solo_central.mirror_heads where channel=p_channel and enabled;
 if not found then raise exception 'Mirror unavailable';end if;
 select * into g from solo_central.mirror_recovery_grants a where a.channel=p_channel and a.device_id=h.device_id and a.head_revision=h.revision and a.head_hash=h.source_sha256 and a.head_revision=(p_data->>'head_revision')::bigint and a.cursor_revision=(p_data->>'cursor_revision')::bigint and a.cursor_hash=p_data->>'cursor_hash' and a.phone_hash=p_data->>'phone_hash' and a.reviewed_diff_hash=p_data->>'reviewed_diff_hash' and a.run_id is null and a.cancelled_at is null and a.approved_at<=statement_timestamp() and a.expires_at>statement_timestamp() order by a.approved_at desc,a.id limit 1;
 if not found then return jsonb_build_object('state','waiting_owner_grant');end if;
 return jsonb_build_object('state','approved','grant',to_jsonb(g)-'used_at'-'run_id'-'cancelled_at'-'cancelled_run');
end;$$;
revoke all on function public.solo_mirror_recovery_grant(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.solo_mirror_recovery_grant(uuid,text,text,jsonb) to service_role;

-- Cancel only a not-committed recovery intent. A head lock serializes against
-- finish. The immutable historical record/file blobs are never deleted.
create function public.solo_mirror_recovery_cancel(p_channel uuid,p_token_hash text,p_action text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare h solo_central.mirror_heads%rowtype;g solo_central.mirror_recovery_grants%rowtype;v_run uuid;v_grant uuid;
begin
 if p_action is distinct from 'recovery_cancel' or jsonb_typeof(p_data) is distinct from 'object' or (select count(*) from jsonb_object_keys(p_data))<>3 or jsonb_typeof(p_data->'run_id') is distinct from 'string' or jsonb_typeof(p_data->'grant_id') is distinct from 'string' or (p_data->>'source_hash'~'^[a-f0-9]{64}$') is not true then raise exception 'RECOVERY_INVALID';end if;
 if not exists(select 1 from solo_access.devices where channel=p_channel and token_hash=p_token_hash and enabled and expires_at>clock_timestamp()) then raise exception using errcode='28000',message='Access denied';end if;
 v_run:=(p_data->>'run_id')::uuid;v_grant:=(p_data->>'grant_id')::uuid;
 select * into h from solo_central.mirror_heads where channel=p_channel and enabled for update;
 if not found then raise exception 'Mirror unavailable';end if;
 select * into g from solo_central.mirror_recovery_grants where id=v_grant and channel=p_channel for update;
 if not found or g.device_id is distinct from h.device_id or g.phone_hash is distinct from p_data->>'source_hash' or (g.run_id is not null and g.run_id<>v_run) or (g.cancelled_run is not null and g.cancelled_run<>v_run) then raise exception 'RECOVERY_CONFLICT';end if;
 if exists(select 1 from solo_central.mirror_events where channel=p_channel and run_id=v_run) then raise exception 'RECOVERY_ALREADY_COMMITTED';end if;
 if h.revision is distinct from g.head_revision or h.source_sha256 is distinct from g.head_hash then raise exception 'RECOVERY_CONFLICT';end if;
 if exists(select 1 from solo_central.mirror_runs where channel=p_channel and id=v_run and (source_sha256 is distinct from g.phone_hash or base_revision is distinct from g.head_revision)) then raise exception 'RECOVERY_CONFLICT';end if;
 -- Refuse to touch any other staged run; delete only our exact uncommitted run.
 if g.run_id=v_run then delete from solo_central.mirror_runs where channel=p_channel and id=v_run and source_sha256=g.phone_hash and base_revision=g.head_revision;end if;
 update solo_central.mirror_recovery_grants set cancelled_run=v_run,cancelled_at=coalesce(cancelled_at,clock_timestamp()) where id=g.id;
 return jsonb_build_object('state','cancelled','run_id',v_run,'grant_id',g.id,'source_hash',g.phone_hash,'head_revision',h.revision,'head_hash',h.source_sha256);
end;$$;
revoke all on function public.solo_mirror_recovery_cancel(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.solo_mirror_recovery_cancel(uuid,text,text,jsonb) to service_role;
