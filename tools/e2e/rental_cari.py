from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 page=b.new_page(viewport={'width':390,'height':844});page.add_init_script("localStorage.setItem('sp_role','boss')")
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto('http://127.0.0.1:8769/index.html#/taseron');page.wait_for_selector('[data-cadd]')
 ids=page.evaluate('''async()=>{const db=await import('./js/db.js');const owner=await db.saveNew('contractors',{name:'TEST Kiralık Araç Sahibi',active:true});const customer=await db.saveNew('customers',{name:'TEST Müşteri',active:true});const vehicle=await db.saveNew('vehicles',{name:'TEST Kiralık Kamyon',type:'Kamyon',ownership:'Taşeron',contractor_id:owner.id,active:true});const work=await db.saveNew('work_records',{date:'2026-01-05',customer_id:customer.id,vehicle_id:vehicle.id,contractor_id:owner.id,work_type:'Hafriyat Nakliye',quantity:1,unit:'Sefer'});return {owner:owner.id,customer:customer.id,vehicle:vehicle.id,work:work.id}}''')
 def route(h):page.goto('http://127.0.0.1:8769/index.html#/'+h)
 route('filo/'+ids['vehicle']+'/edit');page.wait_for_selector('[name=contractor_id]');assert page.locator('[name=contractor_id]').input_value()==ids['owner']
 route('taseron/'+ids['owner']);page.get_by_text('1 işin kira maliyeti henüz girilmemiş.',exact=False).wait_for();page.get_by_text('Kira maliyetini gir',exact=False).click();page.wait_for_selector('[name=document_no]')
 assert page.locator('[name=party_type]').input_value()=='contractor';assert page.locator('[name=party_id]').input_value()==ids['owner'];assert page.locator('[name=cost_category]').input_value()=='Taşeron';assert page.locator('[name=date]').input_value()=='2026-01-05';assert page.locator('[data-item] [name=work_record_id]').input_value()==ids['work']
 result=page.evaluate('''async(ids)=>{const e=await import('./js/enterprise-db.js');const f={party_type:'contractor',party_id:ids.owner,date:'2026-01-05',due_date:'2026-01-05',document_no:'TEST-KIRA-1',bill_kind:'Alış',cost_category:'Taşeron',customer_id:ids.customer,vehicle_id:ids.vehicle,items:[{description:'TEST kiralık kamyon',quantity:1,unit:'Sefer',unit_price:12000,kdv_rate:0,work_record_id:ids.work}]};const bill=await e.savePayable(f,'test-rental-bill');const again=await e.savePayable(f,'test-rental-bill');if(again.id!==bill.id)throw Error('duplicate bill');await e.paySupplier({payable_id:bill.id,date:'2026-01-06',amount:3000,method:'Nakit'},'test-rental-pay');const db=await import('./js/db.js'),{rentalAccount}=await import('./js/rental-core.js');return rentalAccount(await db.dumpAll(),ids.owner)}''',ids)
 assert result['remaining']==9000 and len(result['pending'])==0
 route('taseron/'+ids['owner']);page.get_by_text('Kalan borç ₺',exact=True).wait_for();assert '9.000' in page.locator('main').inner_text() if page.locator('main').count() else '9.000' in page.locator('body').inner_text()
 assert not errors,errors
 print('PASS mobile: owner linkage, pending cost, prefilled cost form, native payable/payment, retry and 9000 remaining');b.close()
