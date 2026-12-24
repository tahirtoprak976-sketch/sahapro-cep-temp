// DRAFT: never deployed by this PR. Requires reviewed SQL and owner grant workflow.
import{makeHandler}from'./recovery-handler.draft.mjs';
import{rpcName}from'./recovery-route.mjs';
const rpc=async args=>{
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
 try{
  const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');if(!key)throw Error('Server credentials missing');
  const r=await fetch(Deno.env.get('SUPABASE_URL')+'/rest/v1/rpc/'+rpcName(args.p_action),{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(args),signal:controller.signal});
  const value=await r.json();return r.ok?{ok:true,value}:{ok:false,code:value.code,message:value.message};
 }finally{clearTimeout(timer);}
};
Deno.serve(makeHandler({rpc}));
