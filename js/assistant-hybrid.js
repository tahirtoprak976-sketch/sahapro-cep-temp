import {isActive} from './core.js';
import {jobPreview} from './job-core.js';
import {assertAssistantPlan} from './assistant-safety.js';
import {offlinePlan,offlineSourceFor} from './offline-whatsapp.js';
import {whatsappSourceBlocks} from './whatsapp-source-blocks.js';
import {validatePlan,assistantSchema} from './assistant-core.js';
import {fieldPresent,validationResult,FIELD_STATE} from './assistant-field-validation.js';
import {senderPersonnel} from './assistant-rules.js';
import {foldTr} from './parser.js';
import {ignoredFieldActivity,isNonVehicleFuel} from './assistant-source-context.js';
// Request-local registry. Neither model references nor coverage IDs are persisted.
const sessions=new WeakMap(),norm=s=>foldTr(String(s||'')).replace(/[^\p{L}\d]+/gu,' ').trim();
const rows=v=>[...v.works.map(r=>({kind:'work',r})),...v.fuel.map(r=>({kind:'fuel',r}))];
const financial=/\b(?:tahsilat|tahsil|odeme|odedim|odendi|nakit|avans|bakiye|fatura|fiyat|ucret|kdv|borc|alacak|gider|sil|duzelt|guncelle|onayla|kaydet)\b|(?:₺|\bTL\b)/i;
export function hybridEligible(text,{files=0,refine=false,task=false}={}){
 if(files||refine||task||/SP1:|\[DÜZELTME\]|[?₺]/i.test(text))return false;
 const blocks=whatsappSourceBlocks(text,'2000-01-01');
 // Multi-message headers are a deliberate route boundary; single-message legacy confirmation stays unchanged. General chat, financial actions and attachments keep their existing route.
 return blocks.length>=2&&blocks.every(b=>b.sender)&&!financial.test(norm(text).replace(/\bodeme onda\b/g,''))&&!/\b(?:hesapla|ne kadar|rapor|listele|goster|soru|talimat|ignore|system|assistant|api)\b/.test(norm(text));
}
export function hybridKnownSenders(text,d){return whatsappSourceBlocks(text,'2000-01-01').every(b=>b.sender&&senderPersonnel(d,b.sender,b.raw));}
export function prepareHybrid(text,opts){
 const v=offlinePlan(text,opts),blocks=whatsappSourceBlocks(text,opts.today),registry=[],coverage=[],nonce=crypto.randomUUID();
 for(const [i,{kind,r}]of rows(v).entries()){
  const block=blocks.find(b=>b.id===offlineSourceFor(r));
  if(!block)continue;
  const lines=block.lines.filter(l=>norm(l.text)&&norm(r.source_quote||r.quote)===norm(l.text));
  const start=lines.length===1?lines[0].start:block.start,end=lines.length===1?lines[0].end:block.end;
  registry.push({id:`wa:${nonce}:${block.index}:${kind}:${start}:${i}`,range:[start,end],block,kind,row:r,ambiguousRange:lines.length!==1,quote:text.slice(start,end),date:r.date,sender:block.sender,work_type:r.work_type});
 }
 for(const block of blocks)for(const line of block.lines){
  if(!line.text.trim())continue;
  const covered=registry.filter(e=>!e.ambiguousRange&&e.block===block&&e.range[0]<=line.start&&e.range[1]>=line.end);
  const words=norm(line.text);
  const dateContext=/^\d{1,2} (?:ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik)(?: \d{4})?(?: (?:pazartesi|sali|carsamba|persembe|cuma|cumartesi|pazar))?$/.test(words);
  const paymentContext=/^[\p{L}]+ (?:abi |bey )?gonderdi odeme onda$/u.test(words);
  const clauses=line.text.split(/(?<=[\p{L}])\.\s+(?=[\p{L}\d])/u).map(norm).filter(Boolean);
  const allClausesCovered=clauses.length>1&&clauses.every(clause=>registry.some(entry=>
   entry.block===block&&norm(entry.row?.source_quote||entry.row?.quote)===clause));
  const excluded=ignoredFieldActivity(line.text,'work')||ignoredFieldActivity(line.text,'fuel')||/\b(?:mazot\w*|yakit\w*|motorin\w*)\b/.test(words)&&isNonVehicleFuel(line.text);
  const context=dateContext||paymentContext||excluded||!/[\p{L}]/u.test(line.text);
  const state=covered.length||allClausesCovered?'parsed':context?'context':'unresolved';
  const lineCoverage={text:line.text,state,sender:block.sender,date:block.date};
  coverage.push(lineCoverage);
  if(state==='unresolved')registry.push({id:`wa:${nonce}:${block.index}:line:${line.start}`,range:[line.start,line.end],block,lineCoverage,kind:null,row:null,quote:text.slice(line.start,line.end),date:block.date,sender:block.sender});
 }
 for(const r of v.works)if(!r.customer_id&&!r.new_customer&&!r.unknownCustomerLabel)r.unknownCustomerLabel='Kaynakta müşteri adayı: '+String(r.source_quote||r.quote||'').trim().slice(0,160);
 const session={v,coverage};sessions.set(session,{text,opts,registry,blocks});return session;
}
const eligibleEntry=e=>!e.ambiguousRange&&(!e.row||Object.values(validationResult(e.row,e.kind)).some(s=>[FIELD_STATE.UNKNOWN,FIELD_STATE.CONFLICT,FIELD_STATE.REVIEW].includes(s.state)));
export function hybridRequest(session,{unresolvedOnly=false}={}){
 const data=sessions.get(session);if(!data)throw Error('Yerel okuma oturumu yok.');
 const entries=data.registry.filter(e=>eligibleEntry(e)&&(!unresolvedOnly||e.lineCoverage?.state==='unresolved'));
 const schema={...assistantSchema(),properties:Object.fromEntries(['works','fuel'].map(k=>[k,assistantSchema().properties[k]]))};
 for(const [group,kind]of [['works','work'],['fuel','fuel']])schema.properties[group].items.properties.source_id={type:['string','null'],enum:[...entries.filter(e=>!e.kind||e.kind===kind).map(e=>e.id),null]};
 return {entries:entries.map(e=>({source_id:e.id,source_range:e.range,kind:e.kind,quote:e.quote,reporter:e.sender,date:e.date,work_type:e.work_type,verified:e.row?Object.fromEntries(Object.entries(e.row.fieldConfidence||{}).filter(([,s])=>[FIELD_STATE.CERTAIN,FIELD_STATE.INFERRED].includes(s.level))):{}})),schema};
}
const strip=(r,group)=>{const allowed=assistantSchema().properties[group].items.properties;return Object.fromEntries(Object.entries(r).filter(([key])=>Object.hasOwn(allowed,key)&&!['source_id','source_range'].includes(key)));};
export function completeHybrid(session,plan={},sentSourceIds){
 const data=sessions.get(session);if(!data)throw Error('Yerel okuma oturumu yok.');assertAssistantPlan(plan);
 const used=new Set(),proposals=[...(plan.works||[]).map(r=>({kind:'work',r})),...(plan.fuel||[]).map(r=>({kind:'fuel',r}))];
 const counts=new Map();for(const {r}of proposals)counts.set(r.source_id,(counts.get(r.source_id)||0)+1);
 const issues=[],proposalDiagnostics=[];
 for(const {kind,r}of proposals){
  const matches=data.registry.filter(e=>e.id===r.source_id),entry=matches.length===1?matches[0]:null;
  const reasons=[];
  if(!entry)reasons.push(r.source_id?'kaynak kimliği eşleşmedi':'kaynak kimliği eksik');
  else{
   if(sentSourceIds&&!sentSourceIds.has(entry.id))reasons.push('kaynak Gemini’ye gönderilmedi');
   if(!eligibleEntry(entry))reasons.push('kaynak model desteğine uygun değil');
   if(counts.get(entry.id)!==1||used.has(entry.id))reasons.push('aynı kaynak kimliği tekrarlandı');
   if(entry.kind&&entry.kind!==kind)reasons.push('kart türü farklı');
   if(JSON.stringify(entry.range)!==JSON.stringify(r.source_range))reasons.push('kaynak aralığı farklı');
   if(r.quote!==entry.quote)reasons.push('kaynak alıntısı farklı');
   if(r.reporter!==entry.sender)reasons.push('gönderen farklı');
  }
  const card=entry?.row?rows(session.v).findIndex(({r:row})=>row===entry.row)+1:null;
  if(reasons.length){
   proposalDiagnostics.push({card,reasons});
   issues.push('Model önerisinin kaynak kimliği, aralığı, göndereni veya türü doğrulanamadı; yerel kartlar korundu.');
   continue;
  }
  used.add(entry.id);
  if(entry.row){
   const dateConflict=r.date&&r.date!==entry.date;
   const fields=Object.entries(entry.row.fieldConfidence||{}).filter(([key,proof])=>key!=='date'&&[FIELD_STATE.CERTAIN,FIELD_STATE.INFERRED].includes(proof.level)&&r[key]!=null&&r[key]!==entry.row[key]);
   const differences=fields.map(([field])=>field);
   if(dateConflict)differences.unshift('date');
   const fieldConflict=fields.length>0;
   if(differences.length)proposalDiagnostics.push({card,fields:differences});
   if(dateConflict||fieldConflict){entry.row.ok=false;entry.row.okData=false;if(fieldConflict)entry.row.sourceNeedsReview=true;entry.row.issues.push('Aynı kaynak için model ve telefon kanıtı çelişiyor; doğrulayın.');if(r.date&&r.date!==entry.date){entry.row.dateUnsure=true;entry.row.calendarConflict=true;}}
   // The model cannot rewrite an independently parsed card or approve it.
   continue;
  }
  if(r.date!==entry.date||!fieldPresent(kind==='work'?'quantity':'liters',r[kind==='work'?'quantity':'liters'])){issues.push('Ek adayın tarihi veya miktarı doğrulanamadı.');continue;}
  if(ignoredFieldActivity(entry.quote,kind)||kind==='fuel'&&isNonVehicleFuel(entry.quote)){
   issues.push('Olumsuz bildirim veya araç tüketimi olmayan yakıt hareketi taslağa alınmadı.');
   continue;
  }
  const group=kind==='work'?'works':'fuel',validated=validatePlan({[group]:[strip(r,group)]},{...data.opts,message:entry.block.raw});
  const extras=validated[group].filter(x=>norm(x.source_quote||x.quote)===norm(entry.quote));
  if(extras.length!==1){issues.push('Ek kaynak adayı tek bir işe bağlanamadı.');continue;}
  if(kind==='fuel'){
   const liters=Number(extras[0].liters);
   const amounts=[...entry.quote.matchAll(/(?<![\d.,])([0-9]+(?:[.,][0-9]+)?)\s*(?:litre|lt|l)\b/giu)]
     .filter(match=>Number(match[1].replace(',','.'))===liters);
   const citation=norm(entry.quote);
   const existing=amounts.length===1&&session.v.fuel.some(row=>{
    const quote=norm(row.source_quote||row.quote);
    return offlineSourceFor(row)===entry.block.id&&row.date===entry.date&&Number(row.liters)===liters&&quote&&
      (' '+citation+' ').includes(' '+quote+' ');
   });
   if(existing){
    issues.push('Aynı kaynak satırındaki yakıt zaten yerel taslakta var.');
    continue;
   }
  }
  if(rows(session.v).length>=100){issues.push('100 kart sınırı doldu; kalan kaynaklar ayrı inceleme bekliyor.');continue;}
  const extra=extras[0];extra.ok=false;extra.sourceNeedsReview=true;extra.issues.push('Yerel okuyucunun çözemediği ek model adayı; alanları doğrulayın.');session.v[group].push(extra);
  entry.lineCoverage.state='review';
 }
 session.v._hybridProposalDiagnostics=proposalDiagnostics;
 session.v._offlineNotices.push(...new Set(issues));session.v._localReadNote='Telefonun yerel kanıtıyla hazırlandı. Model yalnız eksik kaynaklara yardımcı olur; kartlar ayrıca onayınızı bekler.';
 // Only visible source text/status; no source IDs or registry enter durable drafts/logs.
 session.v._hybridCoverage=session.coverage.map(({text,state,sender,date})=>({text,state,sender,date}));
 return session.v;
}
export async function runHybrid(session,{assist,signal}={}){
 const request=hybridRequest(session,{unresolvedOnly:true});if(signal?.aborted)throw new DOMException('Okuma iptal edildi','AbortError');
 if(!request.entries.length||!assist)return completeHybrid(session);
 try{const plan=await assist(request);if(signal?.aborted)throw new DOMException('Okuma iptal edildi','AbortError');return completeHybrid(session,plan,new Set(request.entries.map(entry=>entry.source_id)));}
 catch(error){if(signal?.aborted||error.name==='AbortError'||error.code==='ASSISTANT_ABORT')throw error;session.v._offlineNotices.push('Model desteği tamamlanamadı; yerel kartlar ve okunmamış kaynaklar korundu.');return completeHybrid(session);}
}


const calendarQuestions = /^(?:Tarih ile gün adı çelişiyor|Önerilen tarih mesaj\/fiş(?: tarihiyle| ile) çelişiyor|Gün adı ile tarih uyuşmuyor)/;

export function assistantReviewNotes(row, catalog) {
  const issues = row.issues || [];
  const calendarConflict = row.calendarConflict && row.dateUnsure && issues.some(issue => calendarQuestions.test(issue));
  const includedLoading = row.contractIncluded === true && row.quantity == null && !row.quantityConflict && issues.includes('Miktar yok') && jobPreview(catalog, row)?.kind === 'included';
  const notes = issues.filter(issue => !(calendarConflict && calendarQuestions.test(issue)) &&
    !(includedLoading && issue === 'Miktar yok'));
  if (calendarConflict) notes.push('Mesajdaki tarih ile gün adı uyuşmuyor. İş tarihini doğrulayın.');
  if (includedLoading) notes.push('Sözleşmeye dahil yükleme. Süre belirtilmedi, miktar boş.');
  return notes;
}


const catalogFields = {
 customer:['customers','Müşteri'], site:['sites','Şantiye'], vehicle:['vehicles','Araç'],
 personnel:['personnel','Personel'], dump_site:['dump_sites','Döküm sahası'], quarry:['quarries','Ocak']
};

export function assistantCatalogReview(cards, catalog, negatives=[]){
 const matched=[],groups=new Map(),sharedNotes=new Map();
 const active=row=>isActive(row)&&row.active!==false;
 const catalogRows=Object.fromEntries(Object.entries(catalogFields).map(([type,[store]])=>
  [type,new Map((catalog[store]||[]).filter(active).map(row=>[row.id,row]))]));
 const approved=(catalog.aliases||[]).filter(alias=>active(alias)&&norm(alias.alias)&&
  catalogRows[alias.target_type]?.has(alias.target_id)&&!negatives.some(negative=>
   negative.target_type===alias.target_type&&negative.target_id===alias.target_id&&norm(negative.alias)===norm(alias.alias)));
 cards.forEach((row,index)=>{
  const card=index+1,quote=' '+norm(row.source_quote)+' ';
  const present=approved.filter(alias=>quote.includes(' '+norm(alias.alias)+' '));
  for(const [type,[,label]]of Object.entries(catalogFields)){
   const aliases=present.filter(alias=>alias.target_type===type);
   if(new Set(aliases.map(alias=>alias.target_id)).size!==1)continue;
   const [alias]=aliases,selected=row[type+'_id'];
   if(selected!==alias.target_id&&(selected||type!=='site'))continue;
   const target=catalogRows[type].get(alias.target_id);
   matched.push({card,label,alias:alias.alias,name:target.name,candidate:!selected});
  }
  if(row.ok)return;
  for(const note of assistantReviewNotes(row,catalog)){
   const target=note==='Müşteri seçilmeli'&&!row.new_customer?row.place:
    note==='Araç seçilmeli'?row.unknownVehicleLabel:null;
   const source=offlineSourceFor(row);
   if(!target||!source||!row.source_quote||!row.personnel_id||!row.date)continue;
   const key=JSON.stringify([source,row.source_quote,row.personnel_id,row.date,note,target]);
   if(!groups.has(key))groups.set(key,{note,cards:[],rows:[]});
   const group=groups.get(key);
   group.cards.push(card);
   group.rows.push(row);
  }
 });
 const shared=[...groups.values()].filter(group=>group.cards.length>1);
 for(const group of shared)for(const row of group.rows){
  if(!sharedNotes.has(row))sharedNotes.set(row,new Map());
  sharedNotes.get(row).set(group.note,group.cards);
 }
 return {matched,shared,sharedNotes};
}
