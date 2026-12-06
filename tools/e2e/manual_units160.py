"""Manual work units: actual mobile form, scoped prices and preserved records. TEST data only."""
import argparse,json,uuid,time
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

ap=argparse.ArgumentParser(description=__doc__)
ap.add_argument('url',nargs='?',default='http://localhost:8841/')
ap.add_argument('--artifacts',default='/tmp/solo-manual-units160')
a=ap.parse_args();base=a.url.rstrip('/')+'/'
assert urlparse(base).hostname in ('localhost','127.0.0.1')
out=Path(a.artifacts);out.mkdir(parents=True,exist_ok=True)
units=['Sefer','Saat','Yevmiye','Ton','m³','Adet']
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 c=b.new_context(viewport={'width':360,'height':800},service_workers='block')
 c.add_init_script("localStorage.setItem('sp_role','boss')")
 errors=[];external=[]
 def route(r):
  if urlparse(r.request.url).hostname in ('localhost','127.0.0.1'):r.continue_()
  else:external.append(r.request.url);r.abort()
 c.route('**/*',route);p=c.new_page();p.on('pageerror',lambda e:errors.append(str(e)))
 app=base+'index.html?db=TEST_manual_units160_'+uuid.uuid4().hex
 def view(h):p.goto(app+h);p.wait_for_selector('#screen[data-view-ready="1"]')
 def snap():return p.evaluate("async()=>await(await import('./js/db.js')).dumpAll()")
 view('#/daha')
 ids=p.evaluate("""async()=>{const d=await import('./js/db.js'),C=await import('./js/core.js');
 const c=await d.saveNew('customers',{name:'TEST Unit Customer'},'TEST');
 const v=await d.saveNew('vehicles',{name:'TEST Unit Machine',type:'Manitou'},'TEST');
 const old=await d.saveNew('work_records',{customer_id:c.id,vehicle_id:v.id,date:C.todayStr(),work_type:'Manitou Çalışması',quantity:9,unit:'Adet',price_snapshot:{unit_price:75,amount:675,kdv_rate:0,kdv_included:false}},'TEST');
 for(const [unit,price]of [['Saat',2500],['Sefer',900],['Yevmiye',5000],['Ton',120],['m³',140]])await d.saveNew('price_book',{customer_id:c.id,vehicle_id:v.id,unit,price,kdv_rate:0,kdv_included:false,active:true},'TEST');
 return {customer:c.id,vehicle:v.id,old:old.id};}""")
 before=snap();view('#/isler/new?customer_id='+ids['customer'])
 p.select_option('[name=vehicle_id]',ids['vehicle']);p.select_option('[name=work_type]','Manitou Çalışması')
 visible=p.locator('[name=unit] option').evaluate_all('es=>es.filter(e=>!e.hidden&&!e.disabled).map(e=>e.value)')
 assert visible==units,('MANUAL_WORK_UNITS_RESTRICTED',visible)
 assert p.input_value('[name=unit]')=='Saat','Untouched machine entry keeps its hourly suggestion'
 for unit in units:
  p.select_option('[name=unit]',unit)
  assert p.locator('[data-work-time]').is_visible()==(unit=='Saat'),unit
  assert p.locator('[data-transport-batch]').is_hidden(),unit
 p.select_option('[name=unit]','Sefer');p.select_option('[name=work_type]','Vinç Çalışması')
 assert p.input_value('[name=unit]')=='Sefer','Work type change must not erase the chosen billing unit'
 p.select_option('[name=work_type]','Manitou Çalışması')
 p.screenshot(path=str(out/'manual-unit-options.png'),full_page=True)
 saved=[]
 for unit,quantity,price in [('Sefer',2,900),('Ton',3,120),('m³',4,140),('Yevmiye',1,5000),('Adet',5,None)]:
  p.select_option('[name=unit]',unit);p.fill('[name=quantity]',str(quantity))
  p.fill('[name=description]','TEST unit160 '+unit);p.click('[data-save]')
  p.wait_for_function("()=>!document.querySelector('[data-form] [name=quantity]')")
  rows=[r for r in snap()['work_records'] if r.get('description')=='TEST unit160 '+unit]
  assert len(rows)==1 and rows[0]['unit']==unit and rows[0]['quantity']==quantity,rows
  if price is None:assert rows[0].get('price_snapshot') is None,'Missing Adet price must not borrow Saat price or invent zero'
  else:assert rows[0]['price_snapshot']['unit_price']==price and rows[0]['price_snapshot']['amount']==quantity*price,rows
  saved.append(rows[0]['id'])
  view('#/isler/new?customer_id='+ids['customer']);p.select_option('[name=vehicle_id]',ids['vehicle']);p.select_option('[name=work_type]','Manitou Çalışması')
 view('#/isler/'+ids['old']+'/edit')
 assert p.input_value('[name=unit]')=='Adet' and p.input_value('[name=quantity]')=='9'
 assert next(r for r in snap()['work_records'] if r['id']==ids['old'])==next(r for r in before['work_records'] if r['id']==ids['old'])
 # A saved draft and a repeat both retain a non-hourly unit without rewriting its source.
 p.select_option('[name=unit]','m³');p.fill('[name=quantity]','6')
 p.evaluate("async()=>await(await import('./js/db.js')).draftClear('work')")
 view('#/isler/new?repeat='+saved[0]);assert p.input_value('[name=unit]')=='Sefer'
 p.select_option('[name=unit]','Ton');p.fill('[name=quantity]','7')
 for _ in range(100):
  draft=p.evaluate("async()=>await(await import('./js/db.js')).draftGet('work')")
  if draft and draft.get('unit')=='Ton' and str(draft.get('quantity'))=='7':break
  p.wait_for_timeout(50)
 else:raise AssertionError(('Draft did not retain chosen unit',draft))
 p.reload();p.wait_for_selector('#screen[data-view-ready="1"]');assert p.input_value('[name=unit]')=='Ton' and p.input_value('[name=quantity]')=='7'
 for width in [320,360,390,768]:
  p.set_viewport_size({'width':width,'height':800});assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),width
 after=snap()
 for store in ['cash_records','cari_movements','expense_records','fuel_records','price_book','hakedis']:
  assert before[store]==after[store],store
 assert not errors and not external,(errors,external)
 (out/'result.json').write_text(json.dumps({'units':units,'newRecords':len(saved),'unitSpecificPrices':True,'missingPriceNull':True,'oldRecordUnchanged':True,'repeatAndDraftPreserved':True,'pageErrors':errors},ensure_ascii=False,indent=2))
 print('manual_units160 PASS: all six units; explicit choice preserved; native unit-specific prices and unknown price; old record/repeat/draft preserved; no finance side effects; mobile widths')
 b.close()
