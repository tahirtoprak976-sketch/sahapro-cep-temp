// Temporary pseudonyms are reversed before local validation. Media itself is NOT anonymized.
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const generic=/^(?:kamyon|kamyonet|makine|araç|depo|şantiye|banka|personel|müşteri|test)$/iu;
const stores=['customers','sites','vehicles','personnel','suppliers','bank_accounts','dump_sites','quarries'];
const folded=s=>String(s||'').toLocaleLowerCase('tr-TR').replace(/[^\p{L}\p{N}]/gu,'');
export function relevantAssistantData(d,message=''){
 const keep=new Set(),text=folded(message),active=x=>!x.deleted_at&&x.active!==false;
 for(const s of stores)for(const r of d[s]||[])if(active(r)&&[r.name,r.plate].some(v=>v&&!generic.test(v)&&folded(v).length>=3&&text.includes(folded(v))))keep.add(r.id);
 for(const a of d.aliases||[])if(active(a)&&a.alias&&folded(a.alias).length>=3&&text.includes(folded(a.alias)))keep.add(a.target_id);
 // Only explicit relationships, never unrelated recent customers.
 for(let i=0;i<3;i++)for(const s of stores)for(const r of d[s]||[])if(keep.has(r.id))for(const k of ['customer_id','parent_customer_id','vehicle_id','assignee_id'])if(r[k])keep.add(r[k]);
 const out={};for(const [s,rows]of Object.entries(d)){
  if(!Array.isArray(rows)){out[s]=rows;continue;}
  out[s]=s==='aliases'?rows.filter(r=>keep.has(r.target_id)):stores.includes(s)?rows.filter(r=>keep.has(r.id)):rows.filter(r=>keep.has(r.id)||['customer_id','vehicle_id','site_id','personnel_id'].some(k=>keep.has(r[k])));
 }
 return out;
}
export function assistantPrivacy(d={}){
 const literals=new Set(),reverse=new Map(),forward=new Map(),modelContents=new Map();
 const prefix='SP'+crypto.randomUUID().replaceAll('-','').slice(0,12)+'_';
 const add=v=>{if(typeof v==='string'&&v.trim().length>=3&&!generic.test(v.trim()))literals.add(v.trim());};
 for(const s of stores)for(const r of d[s]||[])for(const k of ['name','plate','phone','telephone','iban','email','address','bank_name'])add(r[k]);
 for(const a of d.aliases||[])add(a.alias);
 const literalPattern=[...literals].sort((a,b)=>b.length-a.length).map(v=>esc(v).replace(/[iİıI]/g,'[iİıI]').replaceAll(' ','\\s+')).join('|');
 const re=new RegExp(`(?<![\\p{L}\\p{N}])(?:${literalPattern?literalPattern+'|':''}TR(?:\\s*\\d){24}|(?:\\+90|0090|0)\\s*5(?:[\\s()-]*\\d){9}|[\\w.+-]+@[\\w.-]+\\.[A-Za-z]{2,})(?![\\p{L}\\p{N}])`,'giu');
 const restore=value=>typeof value==='string'?value.replace(new RegExp(prefix+'\\d+','g'),v=>reverse.get(v)??v):value;
 const mask=value=>String(value).replace(re,v=>{if(!forward.has(v)){const token=prefix+(forward.size+1);forward.set(v,token);reverse.set(token,v);}return forward.get(v);});
 const walk=(value,fn)=>{
  if(typeof value==='string'){
   // Nested plan JSON must remain escaped when an original name contains quotes.
   try{const nested=JSON.parse(value);if(nested&&typeof nested==='object')return JSON.stringify(walk(nested,fn));}catch{}
   const start=value.search(/[\[{]/);if(start>0){try{const nested=JSON.parse(value.slice(start));if(nested&&typeof nested==='object')return fn(value.slice(0,start))+JSON.stringify(walk(nested,fn));}catch{}}
   return fn(value);
  }
  if(Array.isArray(value))return value.map(v=>walk(v,fn));
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,['thoughtSignature','thought_signature','inlineData','inline_data','fileData','file_data'].includes(k)?v:walk(v,fn)]));
  return value;
 };
 // Transform only contents/system text and call arguments/results, never tool/schema definitions or media.
 const part=(p,fn)=>({...p,...(typeof p.text==='string'?{text:walk(p.text,fn)}:{}),...(p.functionCall?{functionCall:{...p.functionCall,args:walk(p.functionCall.args,fn)}}:{}),...(p.functionResponse?{functionResponse:{...p.functionResponse,response:walk(p.functionResponse.response,fn)}}:{})});
 const contents=(c,fn)=>({...c,parts:(c.parts||[]).map(p=>part(p,fn))});
 return {
  request(body){return {...body,...(body.systemInstruction?{systemInstruction:contents(body.systemInstruction,mask)}:{}),contents:(body.contents||[]).map(c=>c.role==='model'&&modelContents.has(JSON.stringify(c.parts))?{...c,parts:modelContents.get(JSON.stringify(c.parts))}:contents(c,mask))};},
  response(body){return {...body,...(body.candidates?{candidates:body.candidates.map(c=>{if(!c.content)return c;const decoded=contents(c.content,restore);modelContents.set(JSON.stringify(decoded.parts),c.content.parts);return {...c,content:decoded};})}:{})};},
  // Do not expose the mapping or persist it.
 };
}

// A photo-only request has no directory to send. Resolve a missing vehicle ID
// locally from an exact, unique registered plate in that row's OCR evidence.
export function resolvePrivateMediaVehicles(plan,d,photoCount=0){
 const vehicles=(d.vehicles||[]).filter(v=>!v.deleted_at&&v.active!==false);
 const groups=['works','fuel','expenses','maintenance'];let changed=false;const result={...plan};
 for(const group of groups)if(Array.isArray(plan[group]))result[group]=plan[group].map(row=>{
  if(row.vehicle_id||!Number.isInteger(row.photo)||row.photo<0||row.photo>=photoCount)return row;
  const text=String(plan.photo_texts?.[row.photo]||'');
  const candidates=vehicles.filter(v=>{const plate=String(v.plate||'').toUpperCase().replace(/[^A-Z0-9]/g,'');if(!/^(0[1-9]|[1-7]\d|8[01])[A-Z]{1,3}\d{2,5}$/.test(plate))return false;return new RegExp('(?<![\\p{L}\\p{N}])'+[...plate].map(esc).join('[\\s-]*')+'(?![\\p{L}\\p{N}])','iu').test(text);});
  if(candidates.length!==1)return row;changed=true;return {...row,vehicle_id:candidates[0].id};
 });
 return changed?result:plan;
}
