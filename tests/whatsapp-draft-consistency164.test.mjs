import assert from 'node:assert/strict';
import { test } from 'node:test';
import { completeHybrid, prepareHybrid } from '../js/assistant-hybrid.js';
import { markDone, parseChat, planDays } from '../js/wa-bulk-core.js';
import { cases, fixture, fixtureSettings, message, source } from './assistant-gold/synthetic-messages/fixture.mjs';

const options = () => ({ d: fixture(), today: source.today_for_test, rules: fixtureSettings().assistant_rules });
const analyze = (text, opts = options()) => completeHybrid(prepareHybrid(text, opts));

test('single and batch readers match all 38 cards on business fields', () => {
  const fields = [
    'personnel_id', 'vehicle_id', 'customer_id', 'site_id', 'date',
    'work_type', 'quantity', 'unit', 'liters', 'source', 'dump_site_id', 'material',
  ];
  const read = rows => rows.map(row => JSON.stringify(fields.map(field => row[field] ?? null))).sort();
  const batch = analyze(message(source.cases.find(c => c.id === 'r00_tumu')));
  const singles = cases.map(c => analyze(message(c)));
  assert.equal(batch.works.length, 33);
  assert.equal(batch.fuel.length, 5);
  for (const group of ['works', 'fuel']) assert.deepEqual(read(batch[group]), read(singles.flatMap(v => v[group])));
});

test('repeated work and an existing match are visible for review without dropping source cards', () => {
  const text = message(cases[0]);
  const opts = options();
  const work = analyze(text, opts).works[0];
  opts.d.work_records = [{ ...work, id: 'TEST_EXISTING' }];
  const batch = analyze([text, text].join('\r\n'), opts);
  assert.equal(batch.works.length, 2);
  assert(batch.works.every(row => row.pasteDup && !row.ok));
  assert.equal(batch._hybridCoverage.filter(line => line.state === 'parsed').length, 2);
});

test('processing one message does not hide another with the same time and 200-character prefix', () => {
  const header = '[05.09.2026 17:06] TEST: ' + 'uzun kaynak '.repeat(19);
  const messages = parseChat(header + '2 sefer\n' + header + '4 sefer');
  assert.equal(messages.length, 2);
  const done = markDone({}, messages.slice(0, 1), '2026-09-06');
  const plan = planDays(messages, { done });
  assert.equal(plan.skippedDone, 1);
  assert.equal(plan.plan[0].msgs.length, 1);
  assert.match(plan.plan[0].text, /4 sefer$/);
  const [old] = parseChat('[05.09.2026 17:06] TEST: 2 sefer');
  assert.equal(planDays([old], { done: { [old.legacyKey]: '2026-09-06' } }).skippedDone, 1);
});
