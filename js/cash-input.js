import {parseTrNumber} from './money-roles.js';
export function cashAmountInput(raw) {
  const s=String(raw??'').trim().replace(/−/g,'-');
  if(!/^[+-]?(?:\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)$/.test(s))throw Error('Geçerli tutar yazın; en fazla iki ondalık basamak kullanın.');
  const amount=parseTrNumber(s.replace(/^[+-]/,''))*(s.startsWith('-')?-1:1);
  if(!Number.isFinite(amount)||Math.abs(amount)>1e12)throw Error('Nakit tutarı geçersiz veya sınırı aşıyor.');
  return amount;
}
