// Server-side foundation only. Never import into the phone/browser bundle.
// The caller must supply an authenticated, server-bound channel and a least-privilege
// parameterized read-only PostgreSQL adapter. No arbitrary SQL or mutation tool exists.
const fields=Object.freeze({
 work_records:['id','date','customer_id','site_id','vehicle_id','personnel_id','work_type','vehicle_type','quantity','unit','material','tonnage','no_charge','included_loading','slip_status'],
 customers:['id','name','active','internal'],
 sites:['id','name','customer_id','active'],
 vehicles:['id','name','plate','type','active'],
 personnel:['id','name','active'],
 price_book:['id','customer_id','site_id','vehicle_id','vehicle_group','vehicle_type','work_type','unit','price','kdv_rate','kdv_included','valid_from','valid_to','active'],
 fuel_records:['id','date','vehicle_id','customer_id','liters','fuel_source','total','unit_price','tank_movement_id'],
 fuel_tank_movements:['id','date','move_type','liters','vehicle_id','fuel_record_id'],
 cari_movements:['id','date','customer_id','type','amount','ref_id','ref_store'],
 cash_records:['id','date','customer_id','site_id','cash_type','cash_status','amount','payment_method','work_record_id'],
 expense_records:['id','date','category','customer_id','site_id','vehicle_id','amount','kdv_amount','net_amount'],
 hakedis:['id','customer_id','site_id','date_from','date_to','hakedis_no','status','subtotal','kdv_total','grand_total'],
 documents:['id','date','category','doc_no','owner_id','owner_type','expiry_date'],
 dump_sites:['id','name','active'],quarries:['id','name','active']
});
const stores=Object.keys(fields);
const dated=new Set(['work_records','fuel_records','fuel_tank_movements','cari_movements','cash_records','expense_records','documents']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.includes(k));
const HEAD="select h.channel,h.revision,h.captured_at,h.verified_at,h.record_count,h.file_count,statement_timestamp() checked_at from solo_central.mirror_heads h join solo_access.devices d using(channel) where h.channel=$1::uuid and h.enabled and d.enabled and d.expires_at>statement_timestamp()";
const STATUS="with head as ("+HEAD+") select revision,captured_at,verified_at,record_count,file_count,checked_at from head";
const PAGE="with head as ("+HEAD+") select h.revision,h.captured_at,h.verified_at,h.record_count,h.file_count,h.checked_at,coalesce(p.rows,'[]'::jsonb) records from head h left join lateral (select jsonb_agg(q.record order by q.entity_id) rows from (select r.entity_id,jsonb_build_object('id',r.entity_id,'payload',coalesce((select jsonb_object_agg(e.key,e.value) from jsonb_each(b.payload)e where e.key=any($3::text[])),'{}'::jsonb)) record from solo_central.mirror_rows r join solo_central.mirror_record_blobs b using(channel,sha256) where r.channel=h.channel and r.store_name=$2 and r.entity_id>$4 and (b.payload->>'deleted_at') is null and ($5::text is null or b.payload->>'date'>=$5) and ($6::text is null or b.payload->>'date'<=$6) and ($7::bigint is null or h.revision=$7) order by r.entity_id limit $8)q)p on true";
export const toolDefinitions=Object.freeze([
 {name:'sync_status',description:'Read last verified SOLO mirror status; not live phone status.',inputSchema:{type:'object',properties:{},additionalProperties:false}},
 {name:'list_records',description:'Read projected non-deleted records from one verified mirror revision. Not a balance or an authoritative calculation.',inputSchema:{type:'object',properties:{store:{type:'string',enum:stores},limit:{type:'integer',minimum:1,maximum:50},after:{type:'string',maxLength:200},expected_revision:{type:'integer',minimum:0},date_from:{type:'string'},date_to:{type:'string'}},required:['store'],additionalProperties:false}}
]);
function status(row){
 if(!row)throw Error('MIRROR_UNAVAILABLE');
 const revision=Number(row.revision),verified=Date.parse(row.verified_at),captured=Date.parse(row.captured_at),checked=Date.parse(row.checked_at);
 if(!Number.isSafeInteger(revision)||revision<0||![verified,captured,checked].every(Number.isFinite)||verified>checked||captured>checked+300000)throw Error('MIRROR_INVALID');
 const age_seconds=Math.floor((checked-verified)/1000);
 return {source:'verified_central_mirror',primary_ready:false,revision,captured_at:new Date(captured).toISOString(),verified_at:new Date(verified).toISOString(),checked_at:new Date(checked).toISOString(),age_seconds,stale:age_seconds>300,record_count:Number(row.record_count),file_count:Number(row.file_count)};
}
export function createReadTools({query,channel}){
 if(typeof query!=='function'||typeof channel!=='string'||!uuid.test(channel))throw Error('SERVER_CONFIGURATION_REQUIRED');
 async function one(sql,params){const x=await query(sql,params);if(!Array.isArray(x)||x.length>1)throw Error('MIRROR_INVALID');return x[0];}
 return async function call(name,args={}){
  if(name==='sync_status'){if(!exact(args,[]))throw Error('INVALID_ARGUMENTS');return status(await one(STATUS,[channel]));}
  if(name!=='list_records'||!exact(args,['store','limit','after','expected_revision','date_from','date_to'])||!Object.hasOwn(fields,args.store))throw Error('INVALID_ARGUMENTS');
  const {store,limit=25,after='',expected_revision=null,date_from=null,date_to=null}=args;
  if(!Number.isInteger(limit)||limit<1||limit>50||typeof after!=='string'||after.length>200||/[\x00-\x1f\x7f]/.test(after)||expected_revision!==null&&(!Number.isSafeInteger(expected_revision)||expected_revision<0)||after&&expected_revision===null||[date_from,date_to].some(d=>d!==null&&!validDate(d))||date_from&&date_to&&date_from>date_to||(date_from||date_to)&&!dated.has(store))throw Error('INVALID_ARGUMENTS');
  const row=await one(PAGE,[channel,store,fields[store],after,date_from,date_to,expected_revision,limit+1]),s=status(row);
  if(expected_revision!==null&&s.revision!==expected_revision)throw Error('REVISION_CHANGED_RESTART');
  if(!Array.isArray(row.records)||row.records.length>limit+1)throw Error('MIRROR_INVALID');
  const selected=row.records.slice(0,limit).map(r=>{
   if(typeof r?.id!=='string'||!r.payload||typeof r.payload!=='object'||Array.isArray(r.payload))throw Error('MIRROR_INVALID');
   const projected=Object.fromEntries(fields[store].filter(k=>k!=='id'&&Object.hasOwn(r.payload,k)&&(r.payload[k]===null||['string','number','boolean'].includes(typeof r.payload[k]))).map(k=>[k,r.payload[k]]));
   return {...projected,id:r.id};
  });
  return {...s,store,records:selected,next:row.records.length>limit?selected.at(-1).id:null};
 };
}
