-- Explicit, independent Ekip customer publication. Older clients only
-- receive siteChoices for parties with published sites.
begin;
create or replace function solo_field.gateway(cmd jsonb) returns jsonb language plpgsql
security definer set search_path='' as $$
declare
  me solo_field.access;
  output jsonb;
  visible_ids text[];
  customer_ids text[];
  publishing_customers boolean := cmd->>'op'='customer_visibility';
  selected_ids text[];
  target_op text;
  choice text := cmd->>'siteMode';
  customer_label text := cmd#>>'{proposal,customer}';
  location_name text := cmd#>>'{proposal,site}';
begin
  select * into me from solo_field.access where uid=auth.uid() and enabled for share;
  if not found or (me.device_session is not null and me.device_session::text is distinct from
      (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id')) then
    raise exception 'FIELD_ACCESS' using errcode='42501';
  end if;
  -- Opt-in per site. Existing SOLO shares were promised to the manager only.
  -- Serialize visibility decisions on the selected rows, in a stable order.
  if publishing_customers or cmd->>'op'='site_visibility' then
    if not me.is_manager then raise exception 'FIELD_ROLE'; end if;
    if cmd-array['op','ids','visible']<>'{}'::jsonb or octet_length(cmd::text)>65536
      or jsonb_typeof(cmd->'visible') is distinct from 'boolean'
      or jsonb_typeof(cmd->'ids') is distinct from 'array' then raise exception 'FIELD_INVALID'; end if;
    if jsonb_array_length(cmd->'ids') not between 1 and 500
      or exists(select from jsonb_array_elements(cmd->'ids') j where jsonb_typeof(j)<>'string')
      then raise exception 'FIELD_INVALID'; end if;
    if publishing_customers then
      selected_ids:=array(select id from solo_field.party_ref where cmd->'ids' ? id order by id for update);
    else
      selected_ids:=array(select id from solo_field.site_ref where cmd->'ids' ? id order by id for update);
    end if;
    if cardinality(selected_ids)<>jsonb_array_length(cmd->'ids') then raise exception 'FIELD_SCOPE'; end if;
  end if;
  if cmd='{"op":"feed"}'::jsonb or selected_ids is not null or cmd ? 'siteMode' then
    visible_ids:=array(select target from (
      select distinct on (target) target,operation from solo_field.control_log
      where operation in ('site_open','site_close') order by target,at desc,id desc
    ) changes where operation='site_open' order by target);
    customer_ids:=array(select target from (
      select distinct on (target) target,operation from solo_field.control_log
      where operation in ('customer_open','customer_close') order by target,at desc,id desc
    ) changes where operation='customer_open' order by target);
  end if;
  if selected_ids is not null then
    target_op:=(case when publishing_customers then 'customer_' else 'site_' end)
      ||(case when (cmd->>'visible')::boolean then 'open' else 'close' end);
    insert into solo_field.control_log(actor,operation,target,at)
      select me.uid,target_op,k,clock_timestamp() from unnest(selected_ids) k
      where (k=any(case when publishing_customers then customer_ids else visible_ids end)) is distinct from (cmd->>'visible')::boolean;
    if found then perform solo_field.notify_change(null); end if;
    return '{"ok":true}'::jsonb;
  end if;
  if cmd->>'op' in ('send_request','review_request','evidence') then return solo_field.requests(me,cmd); end if;
  if cmd->>'op'='accepted' and me.is_manager then
    perform 1 from solo_field.report where id=(cmd->>'report')::uuid for update;
    if (select count(*) from solo_field.request where details->>'slip'=cmd->>'report'
      and details->'rev'=cmd->'rev')<>coalesce((cmd->>'slipCount')::integer,0)
      then raise exception 'FIELD_CONFLICT';end if;
    cmd:=cmd-'slipCount';
  end if;
  -- Untagged old outbox messages remain review-only proposals. The original
  -- event layer compares the full canonical payload and owns replay/role checks.
  if cmd ? 'siteMode' then
    if me.is_manager or cmd->>'op' is distinct from 'submit' or cmd->'task' is distinct from 'null'::jsonb
        or choice is null or choice not in ('manual','listed','new_site','location','new_customer')
        or octet_length(cmd::text)>4096 then raise exception 'FIELD_INVALID'; end if;
    if not exists(select from solo_field.event where request_id=(cmd->>'request')::uuid and actor=me.uid) then
      if choice='location' then
        if not exists(select from solo_field.party_ref p where p.id=any(customer_ids)
          and p.label=customer_label and not exists(select from solo_field.site_ref s
            where s.party=p.id and s.id=any(visible_ids)))
          then raise exception 'FIELD_SITE_CHANGED'; end if;
      elsif choice='new_customer' then
        if exists(select from solo_field.party_ref p
          where (p.id=any(customer_ids) or exists(select from solo_field.site_ref s
            where s.party=p.id and s.id=any(visible_ids)))
          and solo_field.name_key(customer_label) in (solo_field.name_key(p.name),solo_field.name_key(p.label)))
          then raise exception 'FIELD_SITE_CHANGED'; end if;
      elsif choice='manual' then
        if exists(select from solo_field.party_ref p join solo_field.site_ref s on s.party=p.id and s.id=any(visible_ids)
          where solo_field.name_key(customer_label) in (solo_field.name_key(p.name),solo_field.name_key(p.label)))
          then raise exception 'FIELD_SITE_CHANGED'; end if;
      elsif choice='listed' then
        if not exists(select from solo_field.party_ref p join solo_field.site_ref s on s.party=p.id and s.id=any(visible_ids)
          where p.label=customer_label and s.name=location_name)
          then raise exception 'FIELD_SITE_CHANGED'; end if;
      elsif not exists(select from solo_field.party_ref p join solo_field.site_ref s on s.party=p.id and s.id=any(visible_ids)
          where p.label=customer_label)
        or exists(select from solo_field.party_ref p join solo_field.site_ref s on s.party=p.id and s.id=any(visible_ids)
          where p.label=customer_label and solo_field.name_key(s.name)=solo_field.name_key(location_name))
        then raise exception 'FIELD_SITE_CHANGED'; end if;
    end if;
    cmd:=cmd-'siteMode';
  end if;
  output:=solo_field.team_gateway(cmd);
  if cmd='{"op":"feed"}'::jsonb then
    if me.is_manager then
      output:=output||jsonb_build_object('visibleSiteIds',visible_ids,'visibleCustomerIds',customer_ids);
    else
      -- Keep customer-only labels separate for compatibility with older clients.
      output:=output||jsonb_build_object('customerChoices',coalesce((
        select jsonb_agg(jsonb_build_object('label',p.label,'name',p.name) order by p.label)
        from solo_field.party_ref p where p.id=any(customer_ids)
          and not exists(select from solo_field.site_ref s where s.party=p.id and s.id=any(visible_ids))
      ),'[]'::jsonb));
      output:=output||jsonb_build_object('siteChoices',coalesce((
        select jsonb_agg(to_jsonb(c) order by c.label) from (
          select p.label,p.name,jsonb_agg(s.name order by s.name) sites
          from solo_field.party_ref p join solo_field.site_ref s on s.party=p.id and s.id=any(visible_ids)
          group by p.label,p.name
        ) c
      ),'[]'::jsonb));
    end if;
    output:=output||jsonb_build_object('slips',coalesce((select jsonb_agg(r.details||jsonb_build_object('id',r.id)
      order by r.created_at,r.id) from solo_field.request r where r.details ? 'slip' and (me.is_manager or r.sender=me.uid)),'[]'::jsonb));
    output:=output||jsonb_build_object('requests',coalesce((select jsonb_agg(jsonb_build_object(
      'id',r.id,'day',r.day,'worker',r.worker,'kind',r.kind,'details',r.details,'vehicle',r.vehicle,
      'note',r.note,'state',r.state,'feedback',r.feedback,'photo',exists(select from solo_field.evidence where request_id=r.id))
      order by r.created_at desc) from solo_field.request r where (me.is_manager or r.sender=me.uid)
      and not (r.details ? 'slip') and (r.state='pending' or r.day>=(now() at time zone 'Europe/Istanbul')::date-30)),'[]'::jsonb));
  end if;
  return output;
end $$;

revoke all on function solo_field.gateway(jsonb) from public,anon;
grant execute on function solo_field.gateway(jsonb) to authenticated;
commit;
