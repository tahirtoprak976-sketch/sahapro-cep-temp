"""Restore and invoice archive regressions using only loopback and synthetic IndexedDB."""
import json
import sys
from urllib.parse import urlparse
from uuid import uuid4

from playwright.sync_api import sync_playwright

origin = sys.argv[1].rstrip('/') + '/'
assert urlparse(origin).hostname in ('127.0.0.1', 'localhost')
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    context = browser.new_context(service_workers='block')
    context.route('**/*', lambda route: route.continue_() if route.request.url.startswith(origin) else route.abort())
    page = context.new_page()
    name = 'TEST_RESTORE_' + uuid4().hex[:12]
    page.goto(origin + 'README.md?db=' + name)
    assert page.evaluate("async()=> (await (await import('./js/db.js')).openDB()).name") == 'sahapro_cep_db_' + name
    result = page.evaluate("""async () => {
      const db=await import('./js/db.js'), core=await import('./js/core.js'),
        backup=await import('./js/backup.js'), ledger=await import('./js/collect-core.js');
      const date=core.todayStr(), customer_id='TEST_C', vehicle_id='TEST_V';
      await db.put('customers',{id:customer_id,name:'TEST Müşteri'});
      await db.put('customers',{id:'TEST_OTHER',name:'TEST Başka müşteri'});
      await db.put('vehicles',{id:vehicle_id,name:'TEST Araç'});
      const work={id:'TEST_W',customer_id,vehicle_id,date,work_type:'TEST HİZMET',unit:'Saat',quantity:1,
        price_snapshot:{unit_price:1000,amount:1000,kdv_rate:20,kdv_included:false}};
      await db.put('work_records',work);
      const row={work_record_id:work.id,customer_id,vehicle_id,date,work_type:work.work_type,unit:work.unit,
        quantity:work.quantity,...work.price_snapshot};
      const totals=core.calcHakedisTotals([row]);
      const draft=await db.createHakedis({id:'TEST_H',hakedis_no:1,status:'Taslak',customer_id,date_from:date,
        date_to:date,created_date:date,items:totals.lines,subtotal:totals.subtotal,kdv_total:totals.kdv,grand_total:totals.grand});
      await db.finalizeHakedis(draft.id);
      const original=await backup.fullBackup(db);
      const snapshot=async () => JSON.stringify(await db.dumpAll());
      const initial=await snapshot();
      await backup.restoreBackup(db,structuredClone(original));
      const validRepeated=(await snapshot())===initial;

      async function failedRestore(mutate, replace=false) {
        const incoming=structuredClone(original);
        mutate(incoming.data.cari_movements);
        const before=await snapshot();
        let error='';
        try { await backup.restoreBackup(db,incoming,replace); } catch (e) { error=e.message; }
        return {error,unchanged:before===await snapshot()};
      }
      const duplicate=await failedRestore(moves=>moves.push({...moves[0],id:'TEST_DUPLICATE'}));
      const wrongAmount=await failedRestore(moves=>{moves[0].amount=900;},true);
      const wrongCustomer=await failedRestore(moves=>{moves[0].customer_id='TEST_OTHER';},true);
      const missingDebt=await failedRestore(moves=>{moves[0].deleted_at=core.nowISO();},true);

      const siteBackup=structuredClone(original);
      siteBackup.data.sites.push({id:'TEST_SITE',name:'TEST Şantiye',customer_id});
      for (const source of ['metraj','goturu']) {
        siteBackup.data.cari_movements.push({id:'TEST_'+source,type:'Hakedis',date,customer_id,
          amount:50,ref_id:'TEST_SITE',ref_store:'sites',source});
      }
      await backup.restoreBackup(db,siteBackup);
      const afterRestore=await db.dumpAll(), siteBalance=ledger.customerBalances(afterRestore).bal.TEST_C;

      const doc={category:'Fatura',owner_type:'customer',owner_id:customer_id,customer_id,date,doc_no:'TEST-FATURA-001',
        ettn:'44b66912-754c-4e9e-b98d-686ab5489179',title:'TEST fatura',amount:1200};
      const xml='<Invoice><ID>'+doc.doc_no+'</ID><UUID>'+doc.ettn+'</UUID><IssueDate>'+date+'</IssueDate></Invoice>';
      const file=new File([xml],'TEST.xml',{type:'application/xml'});
      const saved=await Promise.all([db.saveInvoiceSourceDocument(doc,file),
        db.saveInvoiceSourceDocument({...doc,ettn:doc.ettn.toUpperCase()},file)]);
      const archives=(await db.listActive('documents')).filter(x=>x.category==='Fatura');
      const attachments=await db.attachmentsFor('document',saved[0].id);
      let conflict=false;
      try {await db.saveInvoiceSourceDocument({...doc,owner_id:'TEST_OTHER',customer_id:'TEST_OTHER'},file);}
      catch(e){conflict=e.message.includes('zaten kayıtlı');}
      return {validRepeated,duplicate,wrongAmount,wrongCustomer,missingDebt,siteBalance,
        claimTotal:afterRestore.hakedis[0].grand_total,siteRows:afterRestore.cari_movements.filter(x=>x.ref_store==='sites').length,
        archive:{count:archives.length,sameId:saved[0].id===saved[1].id,
          reuses:saved.filter(x=>x._existing).length,files:attachments.length,
          bytesPreserved:await attachments[0]?.blob.text()===xml,crossCustomerRejected:conflict},
        balanceAfterArchive:ledger.customerBalances(await db.dumpAll()).bal.TEST_C};
    }""")
    assert result['validRepeated'],result
    for case in ('duplicate','wrongAmount','wrongCustomer','missingDebt'):
        assert 'tek ve uyumlu cari borç' in result[case]['error'] and result[case]['unchanged'],result
    assert result['siteRows']==2 and result['claimTotal']==1200 and result['siteBalance']==1300,result
    assert result['archive']=={'count':1,'sameId':True,'reuses':1,'files':1,'bytesPreserved':True,'crossCustomerRejected':True},result
    assert result['balanceAfterArchive']==1300,result
    print(json.dumps(result,ensure_ascii=False,indent=2))
