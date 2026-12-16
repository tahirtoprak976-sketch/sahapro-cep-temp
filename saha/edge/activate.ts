// The browser presents a random, single-use device capability. No user-supplied
// role, email, redirect or password. Only this function holds the service key.
const base = Deno.env.get("SUPABASE_URL")!;
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const allowed = "https://tahirtoprak976-sketch.github.io";
const headers = {
  "access-control-allow-origin": allowed, "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "cache-control":"no-store", "content-type":"application/json"
};
async function call(path:string, body:unknown, method="POST"){
  const res=await fetch(base+path,{method,headers:{
    apikey:service,authorization:"Bearer "+service,"content-type":"application/json"
  },body:JSON.stringify(body)});
  if(!res.ok) throw Error("activation failed");
  return await res.json();
}
Deno.serve(async req=>{
  const deny=()=>new Response('{"error":"Kodu ve geçerlilik süresini kontrol edin."}',{status:403,headers});
  const origin=req.headers.get("origin");
  if(origin && origin!==allowed) return deny();
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(req.method!=="POST"||!req.headers.get("content-type")?.startsWith("application/json")||
     Number(req.headers.get("content-length"))>180)return deny();
  try{
    const data=await req.json();
    if(Object.keys(data).length!==1||typeof data.code!=="string"||!/^[a-f0-9]{32,64}$/.test(data.code))return deny();
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(data.code));
    const hash_in=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
    const nonce_in=crypto.randomUUID();
    const rpc="/rest/v1/rpc/solo_field_activate";
    const {account}=await call(rpc,{hash_in,nonce_in});
    const password=crypto.randomUUID()+crypto.randomUUID().slice(0,24)+"Z!3";
    const path="/auth/v1/admin/users";
    const user=account?await call(path+"/"+account,{password},"PUT")
      :await call(path,{email:crypto.randomUUID()+"@device.example.com",password,email_confirm:true});
    if(!user?.id||!user?.email||(account&&user.id!==account))return deny();
    const token=await call("/auth/v1/token?grant_type=password",{email:user.email,password});
    if(token.user.id!==user.id)return deny();
    const jwt=token.access_token.split(".")[1].replaceAll("-","+").replaceAll("_","/");
    const session_in=JSON.parse(atob(jwt)).session_id;
    const result=await call(rpc,{hash_in,nonce_in,account_in:user.id,session_in});
    if(!result.activated)return deny();
    return new Response(JSON.stringify({access_token:token.access_token,refresh_token:token.refresh_token}),{headers});
  }catch{return deny();}
});
