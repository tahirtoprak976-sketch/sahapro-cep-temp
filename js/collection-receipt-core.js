// Receipt evidence and original-file integrity. Never authorizes a payment.
import {numbersInText} from './ai-assist.js';
import {prepareAttachment,safeAttachmentName} from './attachment-safety.js';
const fold=s=>String(s||'').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i');
export const collectionReceiptKey='assistant-collection-receipt171';
export function validTRIban(value){const s=String(value||'').replace(/\s/g,'').toUpperCase();if(!/^TR\d{24}$/.test(s))return null;let n=0;for(const c of s.slice(4)+s.slice(0,4)){const digits=/[A-Z]/.test(c)?String(c.charCodeAt(0)-55):c;for(const d of digits)n=(n*10+Number(d))%97;}return n===1?s:null;}
export function receiptEvidence(proposal,{photoTexts=[],photoCount=photoTexts.length,banks=[]}={}){
 const amount=Number(proposal.amount);if(!(Number.isFinite(amount)&&amount>0))return {photo:null,bank_id:null,iban:null};
 let photo=proposal.photo;
 if(photo==null&&photoCount===1&&photoTexts.length===1&&/dekont|\bfast\b|\beft\b|havale|transfer/.test(fold(photoTexts[0])))photo=0;
 if(!Number.isInteger(photo)||photo<0||photo>=photoCount||typeof photoTexts[photo]!=='string')return {photo:null,bank_id:null,iban:null};
 const text=photoTexts[photo],blocked=/basarisiz|iptal|beklemede|odeme emri|islem talimati|gerceklesmedi/.test(fold(photoTexts[photo])),receipt=/dekont|\bfast\b|\beft\b|havale|transfer/.test(fold(text));
 if(!receipt||!numbersInText(text).has(Number(proposal.amount)))return {photo:null,bank_id:null,iban:null};
 // Only the explicitly labelled recipient IBAN can select the receiving company account.
 if(blocked)return {photo,bank_id:null,iban:null,blocked:true};
 const lines=text.split(/\r?\n/);const found=[];
 for(let i=0;i<lines.length;i++)if(/alici.*iban|iban.*alici|hesabina.*iban|recipient.*iban/.test(fold(lines[i]))){const span=lines.slice(i,i+2).filter((line,j)=>j===0||!/gonderen|sender/.test(fold(line))).join(' ');for(const m of span.matchAll(/TR(?:[ \t]*\d){24}(?!\d)/gi)){const v=validTRIban(m[0]);if(v)found.push(v);}}
 const ibans=[...new Set(found)],iban=ibans.length===1?ibans[0]:null,matched=iban?banks.filter(b=>!b.deleted_at&&b.active!==false&&validTRIban(b.iban)===iban):[];
 return {photo,iban,bank_id:matched.length===1?matched[0].id:null};
}
export async function prepareCollectionReceipt(file){const safe=await prepareAttachment(file);const bytes=await safe.arrayBuffer(),hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');return {blob:safe,hash,name:safeAttachmentName(file.name,safe.type)};}
export function collectionAttachment(record,receipt){return {id:crypto.randomUUID(),record_type:'cash_records',record_id:record.id,name:receipt.name,type:receipt.blob.type,size:receipt.blob.size,blob:receipt.blob,src_sha256:receipt.hash,kind:'scan_original',created_at:new Date().toISOString()};}
export function receiptOwner(data,hash){const hits=(data.attachments||[]).filter(a=>['cash','cash_records'].includes(a.record_type)&&a.src_sha256===hash);if(!hits.length)return null;const ids=[...new Set(hits.map(a=>a.record_id))];if(ids.length!==1)throw Error('Dekont birden fazla tahsilata bağlı; kayıtları inceleyin');const r=(data.cash_records||[]).find(r=>r.id===ids[0]);if(!r||r.deleted_at)throw Error('Dekontun önceki tahsilatı silinmiş veya eksik; yeniden para yazılmaz');return r;}
export function assertReceiptPayment(row,f){if(row.cash_type!=='Müşteriden Para Alındı'||row.payment_method!=='Havale'||row.customer_id!==f.customer_id||row.bank_account_id!==f.bank_account_id||row.date!==f.date||row.amount!==f.amount)throw Object.assign(Error('Bu dekont farklı bilgilerle zaten kayıtlı; ikinci tahsilat oluşturulmadı'),{code:'OP_CONFLICT'});}
