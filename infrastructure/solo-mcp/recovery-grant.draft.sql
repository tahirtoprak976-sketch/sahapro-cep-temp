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
 check(expires_at>approved_at and expires_at<=approved_at+interval '15 minutes'),
 check((run_id is null)=(used_at is null))
);
alter table solo_central.mirror_recovery_grants enable row level security;
revoke all on solo_central.mirror_recovery_grants from public,anon,authenticated,service_role;
grant select on solo_central.mirror_recovery_grants to service_role;
grant update(run_id,used_at) on solo_central.mirror_recovery_grants to service_role;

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
 if not found or g.expires_at<=clock_timestamp() or g.approved_at>clock_timestamp() or g.device_id is distinct from h.device_id or g.head_revision is distinct from h.revision or g.head_hash is distinct from h.source_sha256 or g.phone_hash is distinct from (v_begin->>'sha256') or g.phone_hash is distinct from encode(sha256(convert_to(v_begin->>'manifest','UTF8')),'hex') or g.reviewed_diff_hash is distinct from (p_data->>'reviewed_diff_hash') or g.device_id is distinct from (v_manifest->>'device_id') or g.head_revision is distinct from (v_begin->>'base_revision')::bigint or (g.run_id is not null and g.run_id<>v_run) then raise exception 'RECOVERY_CONFLICT';end if;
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
