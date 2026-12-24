"""Local Chromium and synthetic IndexedDB only."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
from urllib.parse import urlparse
from uuid import uuid4

from playwright.sync_api import sync_playwright

origin = sys.argv[1].rstrip('/') + '/'
assert urlparse(origin).hostname in ('127.0.0.1', 'localhost')
output = Path(sys.argv[2])
output.mkdir(parents=True, exist_ok=True)
app = origin + 'index.html?db=TEST_claim_review_' + uuid4().hex

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    context = browser.new_context(viewport={'width':390, 'height':850}, service_workers='block', accept_downloads=True)
    context.add_init_script("localStorage.setItem('sp_role','boss')")
    external, errors = [], []

    def restrict(route):
        if route.request.url.startswith(origin):
            route.continue_()
        else:
            external.append(route.request.url)
            route.abort()

    context.route('**/*', restrict)
    page = context.new_page()
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(9000)
    page.goto(app + '#/hakedis')
    page.wait_for_selector('[data-prep-entry]')

    claim = page.evaluate("""async () => {
      const db = await import('./js/db.js'), core = await import('./js/core.js');
      const date = core.todayStr(), customer_id = 'TEST_C', vehicle_id = 'TEST_V';
      await db.put('customers', {id:customer_id, name:'TEST Müşteri'});
      await db.put('vehicles', {id:vehicle_id, name:'TEST Araç'});
      const inputs = [
        ['Sefer',5,3000,{}], ['Saat',3,null,{formula:'CRANE_FIRST_HOUR',first_hour_price:10000,next_hour_price:2500}],
        ['Yevmiye',5,4500,{}], ['Ton',25,600,{}], ['m³',10,1500,{}], ['Adet',7,750,{}],
      ];
      const items = [];
      for (const [index,[unit,quantity,price,extra]] of inputs.entries()) {
        const tariff = {unit,unit_price:price,kdv_rate:20,kdv_included:false,...extra};
        const current = index===0 ? {...tariff,unit_price:2000} : tariff;
        const work = {id:'TEST_W'+index,date,customer_id,vehicle_id,unit,quantity,work_type:'TEST '+unit,
          customer_note:'TEST arşivdeki not',internal_note:'TEST_GIZLI_MAZOT',
          price_snapshot:{...current,amount:core.priceForQuantity({...current,price:current.unit_price},quantity)}};
        await db.put('work_records',work);
        items.push({...tariff,work_record_id:work.id,date,customer_id,vehicle_id,quantity,work_type:work.work_type});
      }
      await db.put('slips',{id:'TEST_SLIP',slip_no:91,status:'Taslak',customer_id,date,work_ids:['TEST_W0']});
      const canvas=document.createElement('canvas');
      const brush=canvas.getContext('2d');brush.fillRect(1,1,20,5);
      const signature=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      await db.signSlip('TEST_SLIP',signature);
      const t=core.calcHakedisTotals(items);
      return db.createHakedis({hakedis_no:991,customer_id,date_from:date,date_to:date,created_date:date,status:'Taslak',
        items:t.lines,subtotal:t.subtotal,kdv_total:t.kdv,grand_total:t.grand});
    }""")
    assert [claim[k] for k in ('subtotal', 'kdv_total', 'grand_total')] == [87750,17550,105300]
    # A concurrent receipt and an offsetting debit can leave the balance unchanged.
    # The displayed total receipts must still be reviewed before archiving.
    assert page.evaluate("""async id => {
      const db=await import('./js/db.js'),{claimFinalReview}=await import('./js/hakedis-review.js');
      const d=await db.dumpAll(), h=d.hakedis.find(x=>x.id===id), first=claimFinalReview(h,d);
      const movement={customer_id:h.customer_id,date:h.created_date};
      d.cari_movements.push({...movement,id:'TEST_IN',amount:-125.03,type:'Tahsilat'},
                            {...movement,id:'TEST_OUT',amount:125.03,type:'Duzeltme'});
      const second=claimFinalReview(h,d);
      return first.after===second.after && first.stamp!==second.stamp &&
        second.account.collected===first.account.collected+125.03;
    }""",claim['id'])
    page.goto(app + '#/hakedis/' + claim['id'])
    page.click('[data-final]')
    review = page.locator('.sheet')
    impact = review.locator('[data-claim-impact]').inner_text()
    for number in ['87.750,00', '17.550,00', '105.300,00', '82.750,00', '+22.550,00']:
        assert number in impact, impact
    line_text = review.locator('[data-claim-review-lines]').inner_text()
    for label in ['Sefer','Saat','Yevmiye','Ton','m³','Adet','İlk saat 10.000,00','sonraki saat 2.500,00','2.000,00','3.000,00']:
        assert label in line_text, label
    page.set_viewport_size({'width':320,'height':850})
    assert review.evaluate('(el)=>el.scrollWidth <= el.clientWidth+1')
    review.locator('[data-x="0"]').click()
    review.wait_for(state='hidden')
    assert page.evaluate("async()=> (await (await import('./js/db.js')).getAll('cari_movements')).length") == 0

    page.click('[data-final]')
    review.locator('[data-x="1"]').wait_for()
    page.evaluate("""async () => {
      const db=await import('./js/db.js'),c=await import('./js/core.js');
      await db.saveNew('cari_movements',{date:c.todayStr(),customer_id:'TEST_C',type:'Duzeltme',amount:100,reason:'TEST eşzamanlı'});
    }""")
    review.locator('[data-x="1"]').click()
    review.get_by_text('Hakediş veya cari bakiye değişti.', exact=False).wait_for()
    assert page.evaluate("async id=> (await (await import('./js/db.js')).get('hakedis',id)).status", claim['id']) == 'Taslak'
    review.locator('[data-x="0"]').click()
    review.wait_for(state='hidden')
    page.click('[data-final]')
    review.locator('[data-x="1"]').click()
    page.wait_for_selector('[data-claim-adjust]')

    def pdf(selector, name):
        with page.expect_download() as download:
            page.click(selector)
        target = output / name
        download.value.save_as(target)
        return hashlib.sha256(target.read_bytes()).hexdigest(), subprocess.check_output(
            ['pdftotext','-layout',str(target),'-'], text=True)

    original_hash, original_text = pdf('[data-pdf]', 'TEST-original.pdf')
    assert all(text in original_text for text in ['87.750,00','17.550,00','105.300,00','TEST arşivdeki not'])
    assert 'TEST_GIZLI_MAZOT' not in original_text
    fingerprint = """async id => {
      const db=await import('./js/db.js'), slip=await db.get('slips','TEST_SLIP'), a=await db.get('attachments',slip.signature_attachment_id);
      return {h:await db.get('hakedis',id), slip, signature:[...new Uint8Array(await a.blob.arrayBuffer())],
        works:(await db.getAll('work_records')).filter(w=>w.id.startsWith('TEST_W'))};
    }"""
    untouched = page.evaluate(fingerprint, claim['id'])

    # The URL may stay identical while a refresh replaces the entire screen.
    ledger = "async () => JSON.stringify(await (await import('./js/db.js')).getAll('cari_movements'))"
    before_refresh = page.evaluate(ledger)
    page.click('[data-claim-adjust]')
    stale = review.locator('[data-claim-correction]')
    stale.locator('[name=unit_price]').fill('2700')
    stale.locator('[name=reason]').fill('TEST eski pencere')
    stale.locator('button[type=submit]').click()
    stale.locator('[data-commit]:enabled').wait_for()
    page.evaluate("async () => (await import('./js/app.js')).renderCurrent()")
    stale.locator('[data-commit]').click()
    stale.wait_for(state='detached')
    assert page.evaluate(ledger) == before_refresh
    assert page.evaluate(fingerprint, claim['id']) == untouched

    page.click('[data-claim-adjust]')
    form = review.locator('[data-claim-correction]')
    form.locator('[name=unit_price]').fill('2800')
    form.locator('[name=kdv_rate]').fill('10')
    form.locator('[name=reason]').fill('TEST_IC_GEREKCE')
    form.locator('button[type=submit]').click()
    form.locator('[data-commit]:enabled').wait_for()
    assert '-2.600,00' in form.locator('[data-correction-preview]').inner_text()
    form.locator('[data-commit]').click()
    page.wait_for_selector('[data-correction-pdf]')
    assert page.evaluate(fingerprint, claim['id']) == untouched
    _, delta_text = pdf('[data-correction-pdf]', 'TEST-delta.pdf')
    assert '2.600,00' in delta_text and 'TEST_IC_GEREKCE' not in delta_text
    assert pdf('[data-pdf]', 'TEST-original-after.pdf')[0] == original_hash

    result = page.evaluate("""async id=>{
      const db=await import('./js/db.js'),{prepareClaimCorrection}=await import('./js/hakedis-review.js'),
        {invoiceDraft}=await import('./js/invoice-core.js'),{customerBalances}=await import('./js/collect-core.js');
      const before=await db.dumpAll(), work='TEST_W0';
      const revised=invoiceDraft(before,'TEST_C');
      const input={unit_price:'2800',kdv_rate:'20',kdv_included:false,reason:'TEST ikinci KDV düzeltmesi'};
      const review=prepareClaimCorrection(before,id,work,input),expected=JSON.stringify(review);
      const raced=await Promise.allSettled([db.saveHakedisCorrection(id,work,input,expected),db.saveHakedisCorrection(id,work,input,expected)]);
      const after=await db.dumpAll();
      const rows=after.cari_movements.filter(m=>m.ref_id===id);
      const row=rows.find(m=>m.claim_correction);
      let mutationBlocked=false;
      try{await db.saveExisting('cari_movements',row,{amount:7},'TEST');}catch{mutationBlocked=true;}
      const w=await db.get('work_records',work);
      await db.saveExisting('work_records',w,{invoice_no:'TEST-FATURA'},'TEST');
      let invoiceBlocked=false;
      try{prepareClaimCorrection(await db.dumpAll(),id,work,{...input,kdv_rate:0});}catch(e){invoiceBlocked=e.message.includes('resmi faturaya');}
      return {draft:[revised.net,revised.kdv,revised.total], statuses:raced.map(r=>r.status).sort(),
        balance:customerBalances(after).bal.TEST_C, rows:rows.map(m=>m.amount).sort((a,b)=>a-b), mutationBlocked, invoiceBlocked};
    }""", claim['id'])
    assert result == {'draft':[86750,15950,102700], 'statuses':['fulfilled','rejected'],
                      'balance':104200, 'rows':[-2600,1400,105300], 'mutationBlocked':True, 'invoiceBlocked':True}, result
    page.evaluate("""async () => {
      const db=await import('./js/db.js'), w=await db.get('work_records','TEST_W1');
      await db.saveExisting('work_records',w,{customer_note:'TEST sonradan değişen not'},'TEST');
    }""")
    assert pdf('[data-pdf]', 'TEST-original-after-note.pdf')[0] == original_hash

    legacy = page.evaluate("""async () => {
      const db=await import('./js/db.js'), core=await import('./js/core.js');
      const date=core.todayStr();
      const w=await db.saveNew('work_records',{date,customer_id:'TEST_C',vehicle_id:'TEST_V',unit:'Adet',
        quantity:1,work_type:'TEST Eski',price_snapshot:{unit_price:100,amount:100,kdv_rate:20,kdv_included:false}},'TEST');
      const t=core.calcHakedisTotals([{...w,...w.price_snapshot,work_record_id:w.id}]);
      const h=await db.createHakedis({hakedis_no:990,customer_id:'TEST_C',date_from:date,date_to:date,created_date:date,status:'Taslak',
        items:t.lines,subtotal:t.subtotal,kdv_total:t.kdv,grand_total:t.grand});
      return db.finalizeHakedis(h.id);
    }""")
    page.goto(app + '#/hakedis/' + legacy['id'])
    legacy_pdf = output / 'TEST-legacy-original.pdf'
    legacy_hash, _ = pdf('[data-pdf]', legacy_pdf.name)
    page.locator('[data-archive-file]').set_input_files(str(legacy_pdf))
    review.locator('[data-x="1"]').click()
    page.get_by_role('button', name='Arşivdeki PDF').wait_for()
    assert pdf('[data-pdf]', 'TEST-legacy-archived.pdf')[0] == legacy_hash
    assert page.evaluate("""async id => {
      const db=await import('./js/db.js'),a=await db.get('attachments','hakedis-original:'+id);
      try {await db.archiveOriginalHakedisPdf(id,a.blob);return false;}catch(e){return a.origin==='uploaded';}
    }""", legacy['id'])
    backup = page.evaluate("""async()=> (await import('./js/backup.js')).fullBackup(await import('./js/db.js'))""")
    restored = context.new_page()
    restored.goto(origin + 'README.md?db=TEST_claim_restore_' + uuid4().hex)
    restored_result = restored.evaluate("""async ({backup,id})=>{
      const db=await import('./js/db.js'), b=await import('./js/backup.js');
      await b.restoreBackup(db,backup);
      const a=await db.get('attachments','hakedis-original:'+id);
      const digest=await crypto.subtle.digest('SHA-256',await a.blob.arrayBuffer());
      const slip=await db.get('slips','TEST_SLIP'), sig=await db.get('attachments',slip.signature_attachment_id);
      const movements=(await db.getAll('cari_movements')).filter(m=>m.ref_id===id&&m.claim_correction);
      return {pdf:[...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,'0')).join(''),
        signature:[...new Uint8Array(await sig.blob.arrayBuffer())], amounts:movements.map(m=>m.amount).sort((a,b)=>a-b)};
    }""", {'backup':backup, 'id':claim['id']})
    assert restored_result == {'pdf':original_hash,'signature':untouched['signature'],'amounts':[-2600,1400]}
    assert not errors and not external, (errors, external)
    print(json.dumps({'checks':'six units, stale review, signed slip, original and legacy PDF bytes, correction PDF privacy, invoice draft, replay, backup restore', **result}, ensure_ascii=False))
