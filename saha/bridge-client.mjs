// Same key and Auth storage as the /ekip/ PWA. No extra owner credential.
import {createClient} from '@supabase/supabase-js';
export const sessionKey='solo-saha-172-session';
const client=createClient(FIELD_URL,FIELD_KEY,{auth:{storageKey:sessionKey,detectSessionInUrl:false,autoRefreshToken:false}});
export async function call(cmd){
  const bridge=['inbox','reserve','finish'].includes(cmd.op);
  const {data,error}=await client.rpc(bridge?'solo_field_bridge':'solo_field_command',{cmd}).abortSignal(AbortSignal.timeout(18000));
  if(error)throw Error(error.message);
  return data;
}
