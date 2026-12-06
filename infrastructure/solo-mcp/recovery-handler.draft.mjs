// DRAFT: not the production handler. Activate only with a reviewed server release.
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const TOKEN=/^[A-Za-z0-9_-]{43}$/;
const ORIGIN='https://tahirtoprak976-sketch.github.io';
export function makeHandler({rpc,cryptoProvider=crypto}){
 return async request=>{
  const origin=request.headers.get('origin'),headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'};
  if(origin===ORIGIN)Object.assign(headers,{'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Headers':'authorization, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'});
  const reply=(x,status=200)=>new Response(JSON.stringify(x),{status,headers});
  if(origin&&origin!==ORIGIN)return reply({error:'Origin denied'},403);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(request.method!=='POST')return reply({error:'POST required'},405);
  const token=request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]+)$/)?.[1];
  if(!TOKEN.test(token||''))return reply({error:'Access denied'},401);
  let reader;
  try{
   if(Number(request.headers.get('content-length'))>1100000)return reply({error:'Too large'},413);
   reader=request.body?.getReader();if(!reader)return reply({error:'Invalid request'},400);
   const chunks=[];let size=0;for(;;){const{done,value}=await reader.read();if(done)break;size+=value.length;if(size>1100000){await reader.cancel();return reply({error:'Too large'},413);}chunks.push(value);}
   const raw=new Uint8Array(size);let at=0;for(const c of chunks){raw.set(c,at);at+=c.length;}
   const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
   if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==3||!UUID.test(body.channel)||!['status','begin','records','file','finish','confirm','recovery_begin','receipt','recovery_review','recovery_grant','recovery_cancel'].includes(body.action)||!body.data||typeof body.data!=='object'||Array.isArray(body.data))return reply({error:'Invalid request'},400);
   const hash=[...new Uint8Array(await cryptoProvider.subtle.digest('SHA-256',new TextEncoder().encode(token)))].map(x=>x.toString(16).padStart(2,'0')).join('');
   const r=await rpc({p_channel:body.channel,p_token_hash:hash,p_action:body.action,p_data:body.data});
   if(!r.ok){if(r.code==='28000')return reply({error:'Access denied'},401);const allowed=['OP_CONFLICT','Incomplete file','Incomplete records','Checksum differs','Capacity unavailable','Invalid source','Source removal requires review','Mirror unavailable','RECOVERY_INVALID','RECOVERY_CONFLICT','RECOVERY_LINEAGE','RECOVERY_ALREADY_COMMITTED'];return reply({error:allowed.includes(r.message)?r.message:'Request unavailable'},409);}
   return reply({ok:true,result:r.value});
  }catch{return reply({error:'Invalid request or service unavailable'},400);}finally{reader?.releaseLock();}
 };
}
