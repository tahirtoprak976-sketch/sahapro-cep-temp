// Complete coherent phone snapshots; only changed content crosses the network.
import {ENTITY_STORES,stableStringify} from './core.js';
export const MIRROR_URL='https://oumoklilsujvjikjvtwu.supabase.co/functions/v1/solo-live-mirror';
export const SETTINGS=['company_profile','crane_first_hour','crane_next_hour','fuel_ref_price','kdv_default','seq_hakedis','seq_slip','vehicle_types_v1','yard_settings'];
export const canonical=v=>stableStringify(JSON.parse(JSON.stringify(v)));
export const digest=async v=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',typeof v==='string'?new TextEncoder().encode(v):v))].map(x=>x.toString(16).padStart(2,'0')).join('');
const order=(a,b)=>a<b?-1:a>b?1:0;
export async function prepareMirror(snapshot){
 if(!snapshot?.captured_at||!ENTITY_STORES.every(s=>Array.isArray(snapshot.data?.[s]))||Object.keys(snapshot.data).length!==ENTITY_STORES.length)throw Error('Tam kayıt görüntüsü gerekli');
 const device=snapshot.meta?.find(m=>m.key==='device_install_id')?.value;if(typeof device!=='string'||!device)throw Error('Kaynak cihaz kimliği bulunamadı');
 const records=[],files=[],content=new Map(),blobs=new Map();
 const sources={...snapshot.data,business_settings:(snapshot.meta||[]).filter(x=>SETTINGS.includes(x.key)).map(x=>({id:x.key,key:x.key,value:x.value}))};
 for(const store of [...ENTITY_STORES,'business_settings']){
  const ids=new Set();for(const row of sources[store].slice().sort((a,b)=>order(a.id,b.id))){if(typeof row.id!=='string'||!row.id||ids.has(row.id))throw Error('Kayıt kimlikleri çakışıyor');ids.add(row.id);const text=canonical(row),sha256=await digest(text);records.push({store,id:row.id,sha256});content.set(JSON.stringify([store,row.id]),{store,id:row.id,sha256,canonical_json:text});}
 }
 const ids=new Set();let bytes=0;
 for(const a of (snapshot.attachments||[]).slice().sort((a,b)=>order(a.id,b.id))){const{blob,...meta}=a;if(typeof a.id!=='string'||ids.has(a.id)||!(blob instanceof Blob)||a.size!==blob.size)throw Error('Ek dosya görüntüsü doğrulanamadı');ids.add(a.id);bytes+=blob.size;const sha256=await digest(await blob.arrayBuffer());files.push({id:a.id,sha256,bytes:blob.size,metadata:canonical(meta)});blobs.set(a.id,blob);}
 if(records.length>10000||files.length>500||bytes>134217728)throw Error('Merkezi kopya kapasitesi incelenmeli');
 const manifest={format:'SAHAPRO_LIVE_MIRROR_V1',device_id:device,stores:[...ENTITY_STORES,'business_settings'],records,files};const text=canonical(manifest);if(new TextEncoder().encode(text).length>800000)throw Error('Kayıt dizini kapasitesi incelenmeli');
 return{manifest,text,hash:await digest(text),captured_at:snapshot.captured_at,content,blobs};
}
export function revisionVerdict(head,local,hash){
 if(!head||!Number.isSafeInteger(head.revision)||head.revision<0)throw Error('Merkezi sürüm yanıtı geçersiz');
 if(head.source_sha256===hash)return 'same';
 if(local?.revision===head.revision||!local&&head.revision===0)return 'publish';
 throw Error('Cihaz ile merkez sürümü farklı. Kayıtlar korunuyor; bağlantıyı incelemek gerekiyor.');
}
export async function publishMirror(plan,head,call,{id=crypto.randomUUID(),check=()=>true,onProgress=()=>{}}={}){
 const send=async(action,data)=>{if(!check())throw Error('Eşitleme duraklatıldı');return call(action,data);};
 const begin=await send('begin',{id,base_revision:head.revision,captured_at:plan.captured_at,manifest:plan.text,sha256:plan.hash});
 if(!Array.isArray(begin.records)||!Array.isArray(begin.files))throw Error('Merkezi aktarım yanıtı geçersiz');
 const needed=begin.records.map(k=>{if(!Array.isArray(k)||k.length!==2)throw Error('Kayıt isteği geçersiz');const row=plan.content.get(JSON.stringify(k));if(!row)throw Error('Kaynakta olmayan kayıt istendi');return row;});
 let batch=[],size=0;for(const row of needed){const n=JSON.stringify(row).length;if(batch.length&&(size+n>300000||batch.length>=50)){await send('records',{id,rows:batch});batch=[];size=0;}batch.push(row);size+=n;}if(batch.length)await send('records',{id,rows:batch});
 for(const fileId of begin.files){const blob=plan.blobs.get(fileId);if(!blob)throw Error('Kaynakta olmayan dosya istendi');for(let part=0;part<Math.max(1,Math.ceil(blob.size/196608));part++){const bytes=new Uint8Array(await blob.slice(part*196608,(part+1)*196608).arrayBuffer());let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));await send('file',{id,file_id:fileId,part,base64:btoa(s),sha256:await digest(bytes)});}onProgress();}
 const result=await send('finish',{id});if(result.source_sha256!==plan.hash||result.revision!==head.revision+1||result.record_count!==plan.manifest.records.length||result.file_count!==plan.manifest.files.length)throw Error('Merkezi kayıt makbuzu uyuşmadı');return result;
}

 // Fixed diagnostic fields only; no token, device ID, record content or raw exceptions.
 export function mirrorDiagnostic(phase,error,at=new Date().toISOString()){
  const phases=['status','snapshot','prepare','revision','begin','records','file','finish','confirm','receipt','local_cursor','disabled'];
  const p=phases.includes(phase)?phase:'unknown';
  const labels={status:'Sunucu durumu',snapshot:'Telefon görüntüsü',prepare:'Kayıt/dosya doğrulama',revision:'Revizyon kontrolü',begin:'Aktarım başlangıcı',records:'Kayıt aktarımı',file:'Dosya aktarımı',finish:'Atomik yayın',confirm:'Güncellik doğrulaması',receipt:'Makbuz kontrolü',local_cursor:'Yerel makbuz',disabled:'Merkez kapalı',unknown:'Bilinmeyen aşama'};
  return {state:'waiting',at,phase:p,message:'Merkezi kopya bekliyor: '+labels[p]+'. Telefon kayıtları korunuyor.'};
 }
