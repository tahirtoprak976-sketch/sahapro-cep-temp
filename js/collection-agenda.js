// Müşteri bakiyesi tek kaynaktan gelir. Vade ve söz o bakiyenin dağılımıdır.
import {todayStr, addDays, isActive, toKurus, fromKurus, stableStringify} from './core.js';
import {customerOpenItems, receivables} from './collect-core.js';
import {weeklyFinance} from './weekly-finance-core.js';
import {cashAmountInput} from './cashflow-core.js';
import {heldCustomerCash} from './day-close-core.js';
import {realDate} from './work-explorer.js';

export const groups = {
  late:'Tarihi geçen', today:'Bugün', soon:'Sonraki 7 gün',
  later:'Daha sonra', undated:'Tarihsiz', review:'Kontrol gerekli'
};
const amounts = () => Object.fromEntries(Object.keys(groups).map(k => [k,0]));
export const hasPromise = n => !!n?.promise_date || (n?.promise_amount != null && n.promise_amount !== '');
export function promisePatch(date,raw,note,balance) {
  if (!realDate(date)) throw Error('Geçerli bir söz tarihi seçin.');
  const amount = cashAmountInput(raw);
  if (!(amount>0 && toKurus(amount)<=toKurus(balance))) throw Error('Söz tutarı sıfırdan büyük olmalı ve açık alacağı aşmamalı.');
  return {promise_date:date,promise_amount:amount,note:note.trim()};
}
export function updateCollectionNote(notes,id,expected,patch) {
  const old = notes[id] || {};
  if (stableStringify(old)!==stableStringify(expected)) throw Error('Takip notu değişti. Sayfayı yenileyip tekrar kontrol edin.');
  const next = {...old,...patch}, copy = {...notes};
  for (const key of Object.keys(patch)) if (next[key]==='' || next[key]==null) delete next[key];
  if (Object.keys(next).length) copy[id] = next;
  else delete copy[id];
  return copy;
}

export function collectionAgenda(data,{today=todayStr(),notes={}}={}) {
  const end=addDays(today,7), future=new Set(), invalid=new Set(), d={...data};
  // İleri tarihli banka/kasa hareketi, bugün ödenmiş sayılmaz.
  for (const key of ['work_records','cari_movements','cash_records']) {
    d[key]=(data[key]||[]).filter(x=>{
      if (!isActive(x)) return false;
      if (!realDate(x.date)) { invalid.add(x.customer_id); return false; }
      if (x.date>today) { future.add(x.customer_id); return false; }
      if (key==='cari_movements' && (x.amount==null || !String(x.amount).trim() || !Number.isFinite(Number(x.amount)) || !Number.isSafeInteger(toKurus(x.amount)))) {
        invalid.add(x.customer_id);
        return false;
      }
      return true;
    });
  }
  const base=receivables(d,{today,notes}), byId=new Map(base.rows.map(r=>[r.id,r]));
  const calendar=new Map(), held=heldCustomerCash(d,today);
  // Haftalık hesabın aynı plan, kısmi eşleştirme ve söz önceliğini kullan.
  for (const x of weeklyFinance(d,{today,notes}).rows) {
    if (x.direction!=='in' || x.source==='Tarihsiz alacak') continue;
    if (!calendar.has(x.customer_id)) calendar.set(x.customer_id,[]);
    calendar.get(x.customer_id).push(x);
  }
  const rows=[], sums=amounts();
  for (const c of (d.customers||[]).filter(c=>isActive(c)&&!c.internal)) {
    const id=c.id, active=byId.get(id), schedule=calendar.get(id)||[], note=notes[id];
    const custody=held.filter(x=>x.customer_id===id);
    if (!active && !schedule.length && !hasPromise(note) && !invalid.has(id) && !custody.length) continue;
    const row=active||{id,name:c.name,phone:c.phone||'',open:[],total:0,risk:0,advance:customerOpenItems(d,id,today).advance};
    const parts=amounts(), issues=new Set(schedule.flatMap(s=>s.issues));
    let left=toKurus(row.total);
    if (!active && custody.length) issues.add('Açık alacak yok. Kasa teslimi henüz kesinleşmedi.');
    if (invalid.has(id)) issues.add('Geçersiz tarih veya tutar var. Görünen tutar eksik olabilir. Cari ekstreyi inceleyin.');
    if (!active && hasPromise(note)) issues.add('Açık alacak kalmadı. Önceki ödeme sözünü kontrol edin.');
    for (const x of schedule) {
      if (x.bucket==='review') continue;
      const key=x.date<today?'late':x.date===today?'today':x.date<=end?'soon':'later';
      x.group=key;
      parts[key]+=toKurus(x.amount);
      left-=toKurus(x.amount);
    }
    if (left<0) issues.add('Tarihli tutarlar açık alacağı aşıyor. Tahsilatları kontrol edin.');
    const review=issues.size>0;
    parts.undated=left;
    for (const key of Object.keys(groups)) {
      const k=review ? (key==='review' ? toKurus(row.total) : 0) : parts[key];
      sums[key]+=k;
      parts[key]=fromKurus(k);
    }
    const rank=review?2:parts.late?0:parts.today?1:parts.soon?3:parts.later?4:5;
    rows.push({...row,schedule,parts,rank,review,issues:[...issues],invalid:invalid.has(id),future:future.has(id),
      held:custody,planned:schedule.some(x=>x.source==='Vade planı')});
  }
  rows.sort((a,b)=>a.rank-b.rank || (a.schedule[0]?.date||'').localeCompare(b.schedule[0]?.date||'') || b.risk-a.risk || b.total-a.total || a.id.localeCompare(b.id));
  for (const key of Object.keys(sums)) sums[key]=fromKurus(sums[key]);
  return {...base,today,end,rows,sums};
}
