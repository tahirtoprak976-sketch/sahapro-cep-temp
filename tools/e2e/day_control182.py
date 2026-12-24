"""Mobile day review, synthetic IndexedDB and read-only mock field RPC."""
import sys,json,uuid
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

base=sys.argv[1].rstrip('/')+'/'
assert urlparse(base).hostname in ['localhost','127.0.0.1']
out=Path(sys.argv[2]) if len(sys.argv)>2 else Path('/tmp/day182-test')
out.mkdir(parents=True,exist_ok=True)
calls=[];errors=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 c=b.new_context(viewport={'width':360,'height':800},timezone_id='Europe/Istanbul',service_workers='block')
 c.add_init_script("localStorage.setItem('sp_role','boss')")
 p=c.new_page()
 p.set_default_timeout(12000)
 p.on('pageerror',lambda e:errors.append(str(e)))
 def rpc(route):
    req=route.request
    if req.url.startswith(base):return route.continue_()
    if '/rest/v1/rpc/solo_field_' not in req.url:return route.abort()
    headers={'access-control-allow-origin':base.rstrip('/'),'access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':req.headers.get('access-control-request-headers','*')}
    if req.method=='OPTIONS':return route.fulfill(status=204,headers=headers)
    calls.append(req.post_data_json['cmd']['op'])
    return route.fulfill(status=200,headers=headers,json=remote)
 c.route('**/*',rpc)
 url=base+'index.html?db=TEST_dc_'+uuid.uuid4().hex[:12]
 p.goto(url+'#/')
 p.wait_for_selector('[data-home-day] .close-link')
 date=p.evaluate("""async()=>{
 const db=await import('./js/db.js'),core=await import('./js/core.js'),date=core.todayStr();
 const put=(s,row)=>db.put(s,{...core.newRecord({}),...row});
 await put('customers',{id:'C',name:'TEST İnşaat'});
 await put('vehicles',{id:'V',name:'TEST 01',type:'Kamyon'});
 await put('personnel',{id:'P',name:'TEST Usta'});
 await put('dump_sites',{id:'D',own_yard:true,name:'TEST Depo'});
 for(const id of ['A','B','Z'])await put('work_records',{date,id,customer_id:'C',vehicle_id:'V',personnel_id:'P',
   work_type:'Hafriyat Nakliye',unit:'Sefer',quantity:id==='Z'?2:1,dump_site_id:id==='Z'?'D':'outside',
   price_snapshot:id==='B'?{amount:0}:null,customer_fuel_allowance_l:id==='Z'?150:null});
 for(const [id,status,amount] of [['K','PERSONELDE',12500.25],['T','TESLIM_BILDIRILDI',200]])await put('cash_records',
   {id,date,amount,customer_id:'C',personnel_id:'P',cash_type:'Müşteriden Para Alındı',cash_status:status});
 return date;
 }""")
 report=dict(id='TEST1',day=date,state='pending',revision=1,worker='TEST Usta',vehicle='TEST 01',quantity=1,unit='Sefer',proposal=dict(customer='TEST İnşaat',site='TEST Site',activity='TEST iş'))
 remote=dict(manager=True,team=[],tasks=[],reports=[report,dict(report,id='TEST2',state='accepted'),dict(report,id='TEST3',state='rejected')],cash=[],directory=dict(customers=[],sites=[]),siteKeys={},links=[dict(kind='work',id='TEST2',done=True)],archive=[],requests=[])
 state="async()=>JSON.stringify(await (await import('./js/db.js')).dumpAll())"
 mark="async()=>await (await import('./js/db.js')).metaGet('day_closed')"
 before=p.evaluate(state)
 p.click('.close-link')
 p.wait_for_selector('[data-close]:enabled')
 assert 'Bilinmiyor' in p.inner_text('[data-dc=pending]')
 assert p.evaluate(mark) is None
 p.evaluate("""localStorage.setItem('solo-saha-172-session',JSON.stringify({access_token:'TEST.user.123',refresh_token:'TEST',token_type:'bearer',expires_in:3600,expires_at:Date.now()/1000+3500,user:{id:'TEST'}}))""")
 p.click('[data-dc-refresh]')
 p.wait_for_function("()=>document.querySelector('[data-dc-received] strong')?.textContent==='3'")
 def check(key,value):
    assert p.inner_text('[data-dc='+key+'] strong')==value,(key,p.inner_text('[data-day-control]'))
 for key,value in [('pending','1'),('prices','1'),('tickets','2'),('similar','1 grup'),('cash','12.500,25 ₺'),('fuel','150 L')]:
    check(key,value)
 for width in [320,360,412,768]:
    p.set_viewport_size({'width':width,'height':800})
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
    if width==360:p.screenshot(path=out/'merkez.png')
 p.set_viewport_size({'width':360,'height':800})
 p.click('[data-dc=cash] summary')
 assert '200,00' in p.inner_text('[data-dc=cash]')
 p.evaluate('window.scrollTo(0,0)')
 p.screenshot(path=out/'kontrol.png',full_page=True)
 p.click('[data-dc=pending] summary')
 assert 'benzer iş' in p.inner_text('[data-dc=pending]')
 p.click('[data-dc=pending] a[href*="bildirim"]')
 p.wait_for_selector('[data-field-form]')
 assert not p.is_checked('[data-verified]')
 p.goto(url+'#/gunsonu')
 p.wait_for_selector('[data-close]:enabled')
 p.click('[data-close]');p.click('.sheet [data-x="0"]')
 assert p.evaluate(mark) is None
 p.click('[data-close]');p.wait_for_selector('.sheet.show')
 report['revision']=2
 p.click('.sheet [data-x="1"]')
 p.wait_for_selector('[data-close]:enabled')
 assert p.evaluate(mark) is None
 p.click('[data-close]');p.click('.sheet [data-x="1"]')
 p.wait_for_function("()=>document.body.innerText.includes('Son inceleme')")
 assert p.evaluate(mark)['date']==date and p.evaluate(mark)['open']>0
 c.set_offline(True)
 p.wait_for_function("()=>document.querySelector('[data-dc=pending]')?.innerText.includes('Çevrimdışı')")
 check('pending','Bilinmiyor')
 check('cash','12.500,25 ₺')
 assert p.evaluate(state)==before
 assert set(calls)=={'inbox'},calls
 assert not errors,errors
 print('PASS mobile 320/360/412/768, offline identity, pending and transferred states, links, duplicates, split cash custody, receipt count, changed review cancellation, no business writes')
 b.close()
