-- A fresh coherent phone read may confirm unchanged content without a new data revision.
create function public.solo_mirror_confirm(p_channel uuid,p_token_hash text,p_action text,p_data jsonb)returns jsonb language plpgsql security invoker set search_path='' as $$
declare h solo_central.mirror_heads%rowtype;captured timestamptz;
begin
 if not exists(select 1 from solo_access.devices where channel=p_channel and token_hash=p_token_hash and enabled and expires_at>now())then raise exception using errcode='28000',message='Access denied';end if;
 select * into h from solo_central.mirror_heads where channel=p_channel for update;
 if not found or not h.enabled then raise exception'Mirror unavailable';end if;
 if p_action is distinct from'confirm' or jsonb_typeof(p_data)is distinct from'object' or (select count(*)from jsonb_object_keys(p_data))<>3 or jsonb_typeof(p_data->'revision')is distinct from'number' or (p_data->>'revision')::bigint is distinct from h.revision or p_data->>'sha256'is distinct from h.source_sha256 or jsonb_typeof(p_data->'captured_at')is distinct from'string' then raise exception'OP_CONFLICT';end if;
 captured:=(p_data->>'captured_at')::timestamptz;
 if captured<h.captured_at or captured>now()+interval'5 minutes'then raise exception'Invalid source';end if;
 update solo_central.mirror_heads set captured_at=captured,verified_at=now()where channel=p_channel;
 return solo_central.mirror_report(p_channel);
end;$$;
revoke all on function public.solo_mirror_confirm(uuid,text,text,jsonb)from public,anon,authenticated;
grant execute on function public.solo_mirror_confirm(uuid,text,text,jsonb)to service_role;
