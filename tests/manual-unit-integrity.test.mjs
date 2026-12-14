import assert from 'node:assert/strict';
import { test } from 'node:test';
import { priceForQuantity, rankPrices } from '../js/core.js';
import { customerReportData, customerReportSpec } from '../js/customer-report.js';
import { buildReport } from '../js/report-core.js';
import { hakedisItemIssues } from '../js/hakedis-validation.js';
import { signedSlipLabels } from '../js/digital-slip-core.js';

const date = '2026-12-06';
const crane = { formula: 'CRANE_FIRST_HOUR', first_hour_price: 9000, next_hour_price: 3000 };
const price = { unit_price: 9000, kdv_rate: 20, kdv_included: false };

test('hour tariffs apply only to hours, including legacy price-book rules', () => {
  const rules = [
    { id: 'bad', unit: 'Adet', price: 0, ...crane },
    { id: 'good', unit: 'Saat', price: 0, ...crane },
    { id: 'pieces', unit: 'Adet', price: 500 },
  ];
  assert.deepEqual(rankPrices(rules, { unit: 'Adet', date }).map(row => row.e.id), ['pieces']);
  assert.deepEqual(rankPrices(rules, { unit: 'Saat', date }).map(row => row.e.id), ['good']);
  assert.equal(priceForQuantity(rules[0], 3), null);
  assert.match(hakedisItemIssues({ ...crane, ...price, unit: 'Adet', quantity: 3 }).join(' '), /yalnız Saat/);
  assert.deepEqual(hakedisItemIssues({ ...crane, ...price, unit: 'Saat', quantity: 3 }), []);
});

test('customer exports agree on tonnes, signed slip labels, crane tariff and verified claim VAT', () => {
  const work = { id: 'work', customer_id: 'customer', date, unit: 'Saat', quantity: 3,
    price_snapshot: { ...price, ...crane, amount: 15000 } };
  const ton = { ...work, id: 'ton', unit: 'Ton', quantity: 100, price_snapshot: null };
  const original = { id: 'first', work_record_id: work.id, customer_id: work.customer_id, date, unit: 'Saat', slip_no: 1 };
  const data = {
    customers: [{ id: work.customer_id, name: 'TEST' }],
    work_records: [work, ton],
    slips: [
      { ...original, status: 'Revize' },
      { ...original, id: 'signed', status: 'İmzalandı', revision_of: original.id, revision_no: 2, slip_no: 2 },
      { ...original, id: 'draft', status: 'Taslak', revision_of: original.id, revision_no: 3, slip_no: 3 },
      { ...original, id: 'cancelled', status: 'İptal', slip_no: 4 },
      { ...original, id: 'wrong-customer', customer_id: 'other', status: 'İmzalandı', slip_no: 5 },
    ],
    hakedis: [{ id: 'claim', customer_id: work.customer_id, status: 'Kesinleşti', subtotal: 15000, kdv_total: 3000, grand_total: 18000 }],
    cari_movements: [{ id: 'debt', date, customer_id: work.customer_id, type: 'Hakedis', ref_id: 'claim', amount: 18000 }],
  };
  assert.deepEqual([...signedSlipLabels(data).get(work.id)], ['FS-000002']);
  const dashboard = customerReportData(data, work.customer_id, { from: date, to: date, today: date });
  assert.equal(dashboard.totals.tonnage, 100);
  assert.equal(dashboard.account.vat, 3000);
  const customerRow = customerReportSpec(dashboard).sections.find(section => section.title === 'İş Dökümü').rows[0];
  assert.ok(customerRow.includes('FS-000002'));
  assert.ok(customerRow.includes('Vinç tarifesi'));

  const opts = { k: 'musteri', id: work.customer_id, from: date, to: date, today: date };
  const detailed = buildReport(data, opts);
  assert.equal(new Map(detailed.kpis).get('Fişli iş'), '1 / 2');
  assert.equal(new Map(detailed.kpis).get('Doğrulanan hakediş KDV’si'), '3.000,00 ₺');

  data.cari_movements.push({ ...data.cari_movements[0], id: 'duplicate' });
  assert.equal(new Map(buildReport(data, opts).kpis).has('Doğrulanan hakediş KDV’si'), false);
});
