export const CHUNK_BYTES=262144;
export const INTAKE_URL='https://oumoklilsujvjikjvtwu.supabase.co/functions/v1/solo-backup-intake';
export const sha=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
export function readCapability(fragment){const p=new URLSearchParams(fragment.replace(/^#/,'')),id=p.get('id'),key=p.get('key');if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id||'')||!/^[A-Za-z0-9_-]{43}$/.test(key||'')||[...p].length!==2)throw Error('Bağlantı eksik veya geçersiz. Sohbetteki bağlantıyı kullan.');return{id,key};}
export function validFile(file,maxBytes){if(!file||!Number.isSafeInteger(file.size)||file.size<1||file.size>maxBytes||file.name.length>200||!(/\.(sahapro|zip|json)$/i.test(file.name)))throw Error('En fazla '+Math.floor(maxBytes/1048576)+' MB olan SAHAPRO yedeğini veya ZIP dosyasını seç.');}
const messages={'Access denied':'Bağlantının süresi dolmuş veya bağlantı kapatılmış. Yeni bağlantı istemek için sohbete dön.','OP_CONFLICT':'Bu bağlantıda başka bir dosya başlatılmış. Önce seçtiğin dosyanın aynısını kullan.','Incomplete file':'Dosyanın bazı parçaları henüz ulaşmadı. Aynı dosyayı tekrar gönder.','Checksum differs':'Dosya doğrulaması uyuşmadı. Aynı dosyayla yeniden dene.','Capacity unavailable':'Sunucunun dosya alanı kontrol edilmeli. Sohbete dön.','Invalid file size':'Dosya bu bağlantının boyut sınırını aşıyor.'};
export async function callIntake(cap,action,data={},fetcher=fetch){
 for(let attempt=0;attempt<3;attempt++){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
  try{const r=await fetcher(INTAKE_URL,{method:'POST',headers:{Authorization:'Bearer '+cap.key,'Content-Type':'application/json'},body:JSON.stringify({id:cap.id,action,data}),signal:controller.signal,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
   if(r.status>=500||r.status===429)throw Error('transient');const x=await r.json();if(!r.ok||!x.ok)throw Object.assign(Error(messages[x.error]||'Aktarım şu anda tamamlanamadı. Aynı dosyayla tekrar dene.'),{final:true});return x.result;
  }catch(e){if(e.final)throw e;if(attempt===2)throw Error('Bağlantı kesildi. İnternet bağlantını kontrol edip aynı dosyayla tekrar dene.');await new Promise(r=>setTimeout(r,500*(attempt+1)));}finally{clearTimeout(timer);}
 }
}
export async function uploadBackup(file,cap,{fetcher=fetch,onProgress=()=>{}}={}){
 const status=await callIntake(cap,'status',{},fetcher);validFile(file,status.max_bytes);onProgress({phase:'hash',percent:0});
 const digest=await sha(await file.arrayBuffer());const accepted=await callIntake(cap,'begin',{name:file.name,bytes:file.size,sha256:digest},fetcher);
 const count=Math.ceil(file.size/CHUNK_BYTES);if(!Array.isArray(accepted.parts)||accepted.parts.some(n=>!Number.isInteger(n)||n<0||n>=count))throw Error('Sunucu aktarım yanıtı geçersiz.');const known=new Set(accepted.parts);let sent=[...known].reduce((n,i)=>n+Math.min(CHUNK_BYTES,file.size-i*CHUNK_BYTES),0);
 for(let part=0;part<count;part++){
  if(known.has(part))continue;const bytes=new Uint8Array(await file.slice(part*CHUNK_BYTES,(part+1)*CHUNK_BYTES).arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  await callIntake(cap,'part',{part,base64:btoa(binary),sha256:await sha(bytes)},fetcher);sent+=bytes.length;onProgress({phase:'upload',percent:Math.floor(sent/file.size*100)});
 }
 onProgress({phase:'verify',percent:100});const receipt=await callIntake(cap,'finish',{},fetcher);if(receipt.state!=='complete'||receipt.bytes!==file.size||receipt.sha256!==digest||receipt.id!==cap.id)throw Error('Sunucu dosya makbuzu uyuşmuyor.');return receipt;
}
