import {calcHakedisLine, fromKurus, isActive, toKurus, todayStr} from './core.js';
import {customerLedgerMovements} from './collect-core.js';
import {hakedisLedgerAmounts} from './hakedis-finance.js';
import {assertHakedisDocument, assertHakedisItems, assertHakedisSources, hakedisNumber} from './hakedis-validation.js';

export const claimPdfId = id => 'hakedis-original:' + id;
export const isClaimPdf = row => row?.kind === 'hakedis_original_pdf';

const money = value => fromKurus(value);
const sum = rows => rows.reduce((total, row) => total + toKurus(row.amount), 0);
const tariff = line => ({
  unit_price: hakedisNumber(line.unit_price),
  first_hour_price: hakedisNumber(line.first_hour_price),
  next_hour_price: hakedisNumber(line.next_hour_price),
  kdv_rate: hakedisNumber(line.kdv_rate),
  kdv_included: line.kdv_included === true,
});

export function claimFinalReview(h, data) {
  assertHakedisDocument(h);
  assertHakedisSources(h, data);
  const movements = customerLedgerMovements(data, h.customer_id);
  const ids = new Set(h.items.map(item => item.work_record_id));
  const before = sum(movements);
  // The archive and the final confirmation must use the same ledger snapshot.
  // A receipt can change even if another movement offsets it in the balance.
  const collected = -sum(movements.filter(m => m.type === 'Tahsilat')) || 0;
  const asOf = todayStr();
  const pending = sum(movements.filter(m => m.type === 'Is' && ids.has(m.ref_id)));
  const change = toKurus(h.grand_total) - pending;
  const works = new Map(data.work_records.map(work => [work.id, work]));
  return {
    before: money(before), pending: money(pending), change: money(change), after: money(before + change),
    account: {collected: money(collected), balance: money(before + change), asOf},
    stamp: JSON.stringify([h, before, pending, collected, asOf, h.items.map(item => works.get(item.work_record_id)),
      data.customers.find(customer => customer.id === h.customer_id)]),
  };
}

export function claimCorrections(data, id) {
  return (data.cari_movements || []).filter(m => isActive(m) && m.type === 'Duzeltme' && m.claim_correction && m.ref_id === id)
    .sort((a, b) => a.claim_correction.number - b.claim_correction.number);
}

export function claimCorrectionLine(h, rows, workId) {
  const line = h.items.find(item => item.work_record_id === workId);
  if (!line) throw Error('Hakediş kalemi bulunamadı.');
  const prior = rows.findLast(row => row.claim_correction.work_id === workId)?.claim_correction.after;
  return prior ? {...line, ...prior} : line;
}

export function prepareClaimCorrection(data, claimId, workId, input) {
  const h = data.hakedis.find(row => row.id === claimId && isActive(row) && row.status === 'Kesinleşti');
  if (!h) throw Error('Kesinleşmiş hakediş bulunamadı.');
  assertHakedisDocument({...h, status:'Taslak'});
  const customer = data.customers.find(row => row.id === h.customer_id && isActive(row));
  const movements = data.cari_movements.filter(isActive);
  const debt = movements.find(m => m.ref_id === claimId && m.type === 'Hakedis');
  if (!customer || !debt || !hakedisLedgerAmounts(data.hakedis, movements, debt))
    throw Error('Hakediş ve kayıtlı cari borç birlikte doğrulanamadı.');
  const rows = claimCorrections(data, claimId);
  if (rows.some((row, index) => row.customer_id !== h.customer_id || row.claim_correction.number !== index + 1))
    throw Error('Hakedişin düzeltme geçmişi doğrulanamadı.');
  const line = claimCorrectionLine(h, rows, workId);
  const work = data.work_records.find(row => row.id === workId && isActive(row));
  if (!work || work.customer_id !== h.customer_id || work.unit !== line.unit || hakedisNumber(work.quantity) !== hakedisNumber(line.quantity))
    throw Error('Kaynak iş doğrulanamadı.');
  if (work.invoice_no || work.invoice_doc_id || work.invoice_ettn)
    throw Error('Bu iş resmi faturaya bağlı. Düzeltmeyi muhasebe belgesi üzerinden değerlendirin.');

  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (!reason || reason.length > 500) throw Error('Düzeltme nedenini 1–500 karakterle girin.');
  if (typeof input.kdv_included !== 'boolean') throw Error('KDV dahil veya hariç fiyat temelini seçin.');
  const crane = line.formula === 'CRANE_FIRST_HOUR';
  const fields = crane
    ? (Number(line.quantity) > 1 ? ['first_hour_price', 'next_hour_price'] : ['first_hour_price'])
    : ['unit_price'];
  const next = {...line, kdv_rate:hakedisNumber(input.kdv_rate), kdv_included:input.kdv_included};
  for (const field of fields) {
    const value = hakedisNumber(input[field]);
    const cents = toKurus(value);
    if (value == null || value < 0 || !Number.isSafeInteger(cents) || money(cents) !== value)
      throw Error('Fiyatı en fazla iki ondalık basamakla girin.');
    next[field] = value;
  }
  assertHakedisItems([next]);
  const calculated = calcHakedisLine(next);
  const before = {...tariff(line), amount:Number(line.amount), kdv:Number(line.kdv), total:Number(line.total)};
  const after = {...tariff(next), ...calculated};
  const delta = {};
  for (const key of ['amount', 'kdv', 'total']) {
    const cents = toKurus(after[key]) - toKurus(before[key]);
    if (!Number.isSafeInteger(toKurus(after[key])) || !Number.isSafeInteger(cents) || !Number.isFinite(after[key]))
      throw Error('Düzeltme tutarı hesaplanamadı.');
    delta[key] = money(cents);
  }
  if (!delta.amount && !delta.kdv) throw Error('Net veya KDV tutarında fark yok.');
  const balance = sum(customerLedgerMovements(data, h.customer_id));
  return {
    claim_id:claimId, customer_id:h.customer_id, customer_name:customer.name, claim_no:h.hakedis_no,
    number:rows.length + 1, work_id:workId, date:line.date, work_type:line.work_type, site_name:line.site_name,
    unit:line.unit, quantity:line.quantity, formula:line.formula, before, after, delta, reason,
    balance_before:money(balance), balance_after:money(balance + toKurus(delta.total)),
    prior_id:rows.at(-1)?.id ?? null,
  };
}
