import {hakedisNumber, hakedisSourcePriceReview} from './hakedis-validation.js';
import {claimCorrectionLine, claimCorrections, claimFinalReview, prepareClaimCorrection} from './hakedis-review.js';
import {downloadBlob, esc, fArea, fNum, fSelect, fmtNum, fmtTL, kv, qs, sheet, sheetClose, toast, trDate} from './ui.js';

const money = value => hakedisNumber(value) == null ? 'Belirtilmemiş' : fmtTL(value) + ' ₺';
const signedMoney = value => (value > 0 ? '+' : '') + money(value);

function tariffLabel(price, unit, quantity) {
  if (!price) return 'İş kaydında fiyat yok';
  const amount = price.formula === 'CRANE_FIRST_HOUR'
    ? `İlk saat ${money(price.first_hour_price)}${Number(quantity) > 1 ? ` · sonraki saat ${money(price.next_hour_price)}` : ''}`
    : `${money(price.unit_price)} / ${unit}`;
  const rate = hakedisNumber(price.kdv_rate);
  const basis = price.kdv_included === true ? 'dahil' : price.kdv_included === false ? 'hariç' : 'temeli belirsiz';
  return amount + (rate == null ? ' · KDV oranı belirsiz' : ` · KDV %${rate} ${basis}`);
}

export async function openClaimFinalReview(ctx, id, button) {
  const {db, root, names} = ctx;
  const pageHash = location.hash;
  const currentView = () => root.isConnected && root.contains(button) && location.hash === pageHash;
  const data = await db.dumpAll();
  const h = data.hakedis.find(row => row.id === id);
  const review = claimFinalReview(h, data);
  if (!currentView()) return;
  const workById = new Map(data.work_records.map(work => [work.id, work]));
  const {legacyCount} = hakedisSourcePriceReview(h, data.work_records);
  const sh = sheet(`<h3>Hakediş son kontrolü</h3>
    <p>${esc(names.customers[h.customer_id] || 'Müşteri')} · ${trDate(h.date_from)} – ${trDate(h.date_to)}</p>
    <div class="card" data-claim-impact>
      ${kv('Hakediş net', money(h.subtotal))}${kv('Hakediş vergisi', 'KDV ' + money(h.kdv_total))}${kv('Cariye yazılacak hakediş', money(h.grand_total))}
      ${kv('Müşteri toplam tahsilatı', money(review.account.collected))}
      ${kv('Mevcut cari bakiye', money(review.before))}${kv('Bakiyede zaten görünen seçili işler', money(review.pending))}
      ${kv('Net bakiye değişimi', signedMoney(review.change))}${kv('Kesinleşince cari bakiye', money(review.after))}
    </div>
    ${legacyCount ? '<p class="notice warn">Bu eski taslağın kaynak fiyat geçmişi doğrulanamıyor. Kesinleştirerek kaydedilmiş tutarı onaylıyorsunuz.</p>' : ''}
    <div data-claim-review-lines>${h.items.map((item, index) => {
      const source = workById.get(item.work_record_id)?.price_snapshot;
      const differs = hakedisSourcePriceReview({items:[item]}, [workById.get(item.work_record_id)]).priceDifferenceCount;
      return `<article class="card">
        <strong>${index + 1}. ${esc(item.work_type || 'İş')} · ${esc(fmtNum(item.quantity))} ${esc(item.unit)}</strong>
        <p class="small">${trDate(item.date)} · ${esc(item.site_name || item.vehicle_name || '')}
          <a href="#/isler/${encodeURIComponent(item.work_record_id)}" data-claim-source>Kaynak iş</a></p>
        ${kv('İşin kayıtlı tarifesi', tariffLabel(source, item.unit, item.quantity))}
        ${kv('Hakediş tarifesi', tariffLabel(item, item.unit, item.quantity))}
        <p class="small">${esc(item.price_source || 'Kayıtlı fiyat')}${differs ? ' · Kaynakla fark var veya kaynak fiyatı eksik' : ''}</p>
        ${kv('Net', money(item.amount))}${kv('KDV', money(item.kdv))}${kv('Toplam', money(item.total))}
      </article>`;
    }).join('')}</div>
    <p role="alert" data-review-error hidden></p>
    <div class="row" style="gap:8px"><button class="btn ghost grow" data-x="0">Vazgeç</button><button class="btn primary grow" data-x="1">Kesinleştir</button></div>`, {modal:true});
  const confirmButton = qs('[data-x="1"]', sh), cancelButton = qs('[data-x="0"]', sh);
  return new Promise(resolve => {
    const close = () => { if (sh.isConnected) sheetClose(); resolve(); };
    cancelButton.onclick = close;
    sh.querySelectorAll('[data-claim-source]').forEach(link => link.addEventListener('click', close));
    confirmButton.onclick = async () => {
      if (confirmButton.disabled) return;
      // The router detaches the entire previous root, which still contains its button.
      if (!currentView() || !sh.isConnected) { close(); return; }
      confirmButton.disabled = true;
      cancelButton.disabled = true;
      try {
        const [{hakedisSpec}, {buildDocument}] = await Promise.all([import('./pdf.js'), import('./document-engine.js')]);
        const spec = hakedisSpec({...h, status:'Kesinleşti'}, names, {data, account:review.account});
        const blob = await buildDocument(spec);
        if (!currentView() || !sh.isConnected) { close(); return; }
        await db.finalizeHakedis(id, {expected:review.stamp, pdf:new File([blob], spec.filename, {type:blob.type})});
        close();
        if (currentView()) {
          toast('Hakediş kesinleşti, PDF arşivlendi.', 'ok');
          ctx.reload();
        }
      } catch (e) {
        const error = qs('[data-review-error]', sh);
        error.textContent = e.message;
        error.hidden = false;
        cancelButton.disabled = false;
      }
    };
  });
}

export function claimCorrectionHistory(rows) {
  return rows.map(row => {
    const c = row.claim_correction;
    return `<article class="card"><strong>Düzeltme ${esc(c.number)} · ${trDate(row.date)}</strong>
      <p class="small">${esc(c.work_type)} · ${esc(c.reason)}</p>
      ${kv('Önceki tarife', tariffLabel({...c.before, formula:c.formula}, c.unit, c.quantity))}
      ${kv('Düzeltilmiş tarife', tariffLabel({...c.after, formula:c.formula}, c.unit, c.quantity))}
      ${kv('Net fark', signedMoney(c.delta.amount))}${kv('KDV farkı', signedMoney(c.delta.kdv))}
      ${kv('Cari fark', signedMoney(c.delta.total))}
      <button class="btn" data-correction-pdf="${esc(row.id)}">Düzeltme PDF’si</button></article>`;
  }).join('');
}

export async function downloadClaimCorrection(row) {
  const c = row.claim_correction;
  const {exportDocument} = await import('./document-engine.js');
  return exportDocument({
    title:'Hakediş Düzeltmesi', audience:'customer', filename:`SAHAPRO_Hakedis_${c.claim_no}_Duzeltme_${c.number}.pdf`,
    sections:[
      {pairs:[['Müşteri', c.customer_name], ['Asıl hakediş no', String(c.claim_no)], ['Düzeltme no', String(c.number)], ['Düzeltme tarihi', trDate(row.date)]]},
      {pairs:[['İş', c.work_type], ['İş tarihi', trDate(c.date)], ['Şantiye', c.site_name], ['Miktar', `${fmtNum(c.quantity)} ${c.unit}`]]},
      {pairs:[['Önceki tarife', tariffLabel({...c.before, formula:c.formula}, c.unit, c.quantity)],
        ['Düzeltilmiş tarife', tariffLabel({...c.after, formula:c.formula}, c.unit, c.quantity)]]},
      {headers:['Tutar', 'Önceki', 'Düzeltilmiş', 'Fark'], widths:[25,25,25,25], rows:[
        ['Net',money(c.before.amount),money(c.after.amount),signedMoney(c.delta.amount)],
        ['KDV',money(c.before.kdv),money(c.after.kdv),signedMoney(c.delta.kdv)],
        ['Toplam',money(c.before.total),money(c.after.total),signedMoney(c.delta.total)],
      ]},
    ],
  });
}

export function downloadOriginalClaimPdf(archive) {
  // Keep user-supplied originals inert in the app and download the exact bytes.
  downloadBlob(archive.blob, archive.name);
}

export async function openClaimCorrection(ctx, id, button) {
  const {db, root} = ctx;
  const pageHash = location.hash;
  const currentView = () => root.isConnected && root.contains(button) && location.hash === pageHash;
  const data = await db.dumpAll();
  const h = data.hakedis.find(row => row.id === id && row.status === 'Kesinleşti' && !row.deleted_at);
  if (!h || !currentView()) return;
  const rows = claimCorrections(data, id);
  const sh = sheet(`<h3>Hakediş #${esc(h.hakedis_no)} · Fiyat ve KDV düzeltmesi</h3>
    <form data-claim-correction>
      ${fSelect('Hakediş kalemi', 'work_id', h.items.map((item, i) => ({
        v:item.work_record_id, t:`${i + 1}. ${trDate(item.date)} · ${item.work_type || 'İş'} · ${fmtNum(item.quantity)} ${item.unit}`,
      })), h.items[0]?.work_record_id, {req:true})}
      <div data-tariff-fields></div>
      ${fArea('İç düzeltme nedeni', 'reason')}
      <div data-correction-preview aria-live="polite"></div>
      <p role="alert" data-correction-error hidden></p>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button type="button" class="btn ghost" data-close>Vazgeç</button>
        <button type="submit" class="btn">Farkı önizle</button>
        <button type="button" class="btn primary" data-commit disabled>Düzeltmeyi kaydet</button>
      </div>
    </form>`, {modal:true});
  const form = qs('form', sh), select = form.elements.work_id, commit = qs('[data-commit]', sh);
  const preview = qs('[data-correction-preview]', sh), error = qs('[data-correction-error]', sh);
  let approved = null;
  const clear = () => {approved = null; commit.disabled = true; preview.replaceChildren(); error.hidden = true;};
  const render = () => {
    const line = claimCorrectionLine(h, rows, select.value);
    const tariffInputs = line.formula === 'CRANE_FIRST_HOUR'
      ? fNum('İlk saat (₺)', 'first_hour_price', line.first_hour_price ?? '', {req:true, step:'any'}) +
        (Number(line.quantity) > 1 ? fNum('Sonraki saat (₺)', 'next_hour_price', line.next_hour_price ?? '', {req:true, step:'any'}) : '')
      : fNum('Birim fiyat (₺)', 'unit_price', line.unit_price ?? '', {req:true, step:'any'});
    qs('[data-tariff-fields]', form).innerHTML = tariffInputs + fNum('KDV oranı (%)', 'kdv_rate', line.kdv_rate, {req:true, step:'any'}) +
      fSelect('Fiyatın KDV temeli', 'basis', [{v:'excluded',t:'KDV hariç'}, {v:'included',t:'KDV dahil'}], line.kdv_included ? 'included' : 'excluded', {empty:false});
    clear();
  };
  select.onchange = render;
  form.oninput = clear;
  render();
  qs('[data-close]', sh).onclick = () => sheetClose();
  const showError = e => {error.textContent = e.message; error.hidden = false;};
  form.onsubmit = async ev => {
    ev.preventDefault();
    clear();
    const submit = qs('button[type=submit]', form);
    submit.disabled = true;
    const fields = Object.fromEntries(new FormData(form));
    const values = {...fields, kdv_included:fields.basis === 'included'};
    try {
      const latest = await db.dumpAll();
      if (!sh.isConnected || !currentView() || JSON.stringify(Object.fromEntries(new FormData(form))) !== JSON.stringify(fields)) return;
      const result = prepareClaimCorrection(latest, id, values.work_id, values);
      preview.innerHTML = `<div class="card">
        ${kv('Net önce → sonra', `${money(result.before.amount)} → ${money(result.after.amount)}`)}
        ${kv('KDV önce → sonra', `${money(result.before.kdv)} → ${money(result.after.kdv)}`)}
        ${kv('Cariye işlenecek fark', signedMoney(result.delta.total))}
        ${kv('Cari bakiye önce → sonra', `${money(result.balance_before)} → ${money(result.balance_after)}`)}
      </div>`;
      approved = {values, expected:JSON.stringify(result)};
      commit.disabled = false;
    } catch (e) { showError(e); }
    finally { submit.disabled = false; }
  };
  commit.onclick = async () => {
    if (!approved || commit.disabled || !sh.isConnected) return;
    if (!currentView()) { sheetClose(); return; }
    const {values, expected} = approved;
    const controls = [...form.elements];
    controls.forEach(control => {control.disabled = true;});
    try {
      await db.saveHakedisCorrection(id, values.work_id, values, expected);
      if (sh.isConnected) sheetClose();
      if (currentView()) {
        toast('Hakedişe bağlı düzeltme işlendi.', 'ok');
        ctx.reload();
      }
    } catch (e) {
      controls.forEach(control => {control.disabled = false;});
      clear();
      showError(e);
    }
  };
}
