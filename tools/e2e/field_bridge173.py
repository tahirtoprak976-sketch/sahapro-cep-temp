"""Synthetic Saha SQL -> SOLO browser. External network is blocked."""
import base64, functools, http.server, json, os, pathlib, subprocess, threading
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parents[2]
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
httpd = http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(root)))
threading.Thread(target=httpd.serve_forever,daemon=True).start()
origin='http://127.0.0.1:'+str(httpd.server_port)
proc=subprocess.Popen(['node','saha/tests/bridge-rpc.mjs'],cwd=root,text=True,stdin=subprocess.PIPE,stdout=subprocess.PIPE)
def rpc(obj):
    print(json.dumps(obj),file=proc.stdin,flush=True)
    return proc.stdout.readline().strip()
day=proc.stdout.readline().strip()
assert len(day)==10,day
fail_once=['cash']
def intercept(route):
    req=route.request
    if req.url.startswith(origin+'/'): return route.continue_()
    if '/rest/v1/rpc/solo_field_' not in req.url: return route.abort()
    headers={'access-control-allow-origin':origin,'access-control-allow-methods':'POST, OPTIONS',
             'access-control-allow-headers':req.headers.get('access-control-request-headers','*')}
    if req.method=='OPTIONS': return route.fulfill(status=204,headers=headers)
    cmd=req.post_data_json['cmd']
    if cmd['op']=='finish' and cmd['kind'] in fail_once:
        fail_once.pop()
        return route.fulfill(status=400,headers=headers,json={'message':'TEST kesinti'})
    out=json.loads(rpc({'cmd':cmd,'fn':req.url.split('_')[-1]}))
    if 'message' in out: print('SQL',cmd['op'],out['message'])
    return route.fulfill(status=400 if 'message' in out else 200,headers=headers,json=out)

def run(p):
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.route('**/*',intercept)
    p.set_default_timeout(6000)
    p.add_init_script("localStorage.setItem('sp_role','boss')")
    p.goto(origin+'/index.html?db=TEST_INBOX173#/saha-gelen')
    p.wait_for_selector('text=Yönetici cihazını bağla')
    photo=base64.b64encode(p.screenshot(type='jpeg')).decode()
    assert rpc({'photo':photo})=='ok'
    p.evaluate("""async day=>{
      const db=await import('./js/db.js'),add=(s,x)=>db.saveNew(s,{active:true,...x},'TEST');
      const a=await add('personnel',{name:'TEST Personel A'});
      await add('personnel',{name:'TEST Yeni Kişi'});
      const v=await add('vehicles',{name:'Kamyon 01',type:'Kamyon'});
      const c=await add('customers',{name:'TEST Merkez'});
      await add('sites',{name:'Kuzey Şantiyesi',customer_id:c.id});
      await add('price_book',{customer_id:c.id,vehicle_id:v.id,work_type:'Hafriyat Nakliye',unit:'Sefer',price:4500,kdv_rate:20,kdv_included:false,start_date:day});
      localStorage.setItem('solo-saha-172-session',JSON.stringify({access_token:'TEST.user.123',refresh_token:'TEST',
        token_type:'bearer',expires_in:3600,expires_at:Date.now()/1000+3500,user:{id:'TEST'}}));
    }""",day)
    loc=p.locator
    def records(store):
        return p.evaluate("async s=>(await import('./js/db.js')).getAll(s)",store)
    p.click('[data-load]')
    p.wait_for_selector('[data-row]')
    assert loc('[data-row]').count()==10
    def shot(name):
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
        if os.getenv('FIELD_ARTIFACTS'): p.screenshot(path=os.environ['FIELD_ARTIFACTS']+'/'+name+'.png')
    shot('inbox')
    # New and already shared customers have identically named sites. Check scope in SQL.
    p.evaluate("""async()=>{
        const db=await import('./js/db.js'),add=(s,x)=>db.saveNew(s,{active:true,...x},'TEST');
        const existing=(await db.listActive('customers')).find(c=>c.name==='TEST Merkez');
        const newOwner=await add('customers',{name:'TEST Sahibi'});
        for (const c of [existing,newOwner]) await add('sites',{name:'TEST Ortak',customer_id:c.id});
        await add('sites',{name:'TEST Gizli',customer_id:newOwner.id});
    }""")
    p.click('[data-publish]')
    sites=loc('details').filter(has_text='Şantiye')
    if not sites.evaluate('(e)=>e.open'): sites.locator('summary').click()
    assert sites.locator('label').filter(has_text='TEST Ortak').count()==2, 'Unshared customer hides the second site'
    newSite=sites.locator('label').filter(has_text='TEST Ortak').filter(has_text='TEST Sahibi').locator('input')
    oldSite=sites.locator('label').filter(has_text='TEST Ortak').filter(has_text='TEST Merkez').locator('input')
    assert newSite.is_disabled() and oldSite.is_enabled()
    p.evaluate("document.querySelector('[data-directory=sites]').scrollIntoView()")
    shot('sites')
    p.click('[data-all-sites]')
    assert oldSite.is_checked() and not newSite.is_checked()
    assert not loc('[data-directory=customers] input:checked').count()
    p.click('[data-all-sites]')
    assert not oldSite.is_checked()
    customers=loc('details[data-directory=customers]')
    customers.locator('summary').click()
    customer=customers.locator('label').filter(has_text='TEST Sahibi').locator('input')
    customer.check()
    newSite.check()
    customer.uncheck()
    assert newSite.is_disabled() and not newSite.is_checked()
    customer.check()
    newSite.check()
    oldSite.check()
    p.click('[data-share]')
    p.click('[data-x="1"]')
    p.wait_for_selector('[data-list]')
    directory=json.loads(rpc({'fn':'bridge','cmd':{'op':'inbox'}}))['directory']
    parties={c['id']:c['label'] for c in directory['customers']}
    assert sorted(parties[s['party']] for s in directory['sites'] if s['name']=='TEST Ortak')==['TEST Merkez','TEST Sahibi']
    assert not any(s['name']=='TEST Gizli' for s in directory['sites'])
    p.click('[data-publish]')
    p.wait_for_selector('[data-share]')
    assert sites.locator('label').filter(has_text='TEST Ortak').count()==0
    assert sites.locator('label').filter(has_text='TEST Gizli').locator('input').is_enabled()
    p.click('[data-list-back]')
    p.wait_for_selector('[data-list]')
    print('PASS sites visible before customer sharing, explicit choice, both parent keys, no duplicate or unrelated site')
    def review(text):
        loc('article').filter(has_text=text).locator('[data-row]').click()
        p.wait_for_selector('[data-post]')
        assert not loc('[data-verified]').is_checked()
    def pick(k,val=None):
        if val: loc('[name='+k+']').select_option(val)
        else: loc('[name='+k+']').select_option(index=1)
    def save(interrupted=False):
        assert loc('[data-post]').is_enabled(),loc('[data-summary]').inner_text()
        loc('[data-verified]').check()
        loc('[data-post]').click()
        p.click('[data-x="1"]')
        p.wait_for_selector('[data-list], [data-error]:not(:empty)')
        if interrupted:
            assert 'TEST kesinti' in loc('[data-error]').inner_text()
            p.click('[data-list-back]')
            p.wait_for_selector('[data-list]')
        else: assert loc('[data-list]').count(),loc('[data-error]').inner_text()
    review('TEST 5')
    pick('type','Hafriyat Nakliye')
    shot('work')
    save()
    w,=records('work_records')
    assert w['quantity']==5 and w['price_snapshot']['amount']==22500
    print('PASS matched work and price')
    review('Nakit tahsilat')
    shot('cash')
    save(True)
    review('Nakit tahsilat')
    assert 'zaten kayıtlı' in loc('[data-summary]').inner_text()
    save()
    c,=records('cash_records')
    assert c['cash_status']=='PERSONELDE' and c['amount']==1250.25
    print('PASS cash interrupted once, no duplicate, no safe delivery')
    review('TEST Yeni')
    for store in ['customers','sites']:
        p.click('[data-add='+store+']')
        p.click('[data-x="1"]')
        p.click('[data-x="1"]')
        p.wait_for_function("s=>document.querySelector('[name='+s+']').value!==''",arg='customer' if store=='customers' else 'site')
    save()
    assert len(records('work_records'))==2
    print('PASS proposed customer and site')
    for key,store in [('fuel','fuel_records'),('expense','expense_records'),('fault','maintenance_records'),
                      ('advance','payroll_entries'),('leave','izin_kayitlari'),('time','puantaj_kayitlari'),('Fiş / fotoğraf','attachments')]:
        review('TEST '+key if key.isascii() else key)
        if key=='expense':
            pick('category')
            pick('method','Personel Ödedi')
        if key=='advance':
            p.fill('[name=paid]',day)
            pick('method','Nakit')
        if store=='attachments':
            pick('target','work_records')
            pick('record')
        save()
        assert len(records(store))==1
        print('PASS',store)
    assert not loc('[data-row]').count()
    pick('filter','done')
    assert loc('article').count()==10
    p.click('[data-publish]')
    loc('details').filter(has_text='Personel').locator('summary').click()
    loc('label').filter(has_text='TEST Yeni Kişi').locator('input').check()
    p.click('[data-share]')
    p.click('[data-x="1"]')
    p.wait_for_selector('[data-list]')
    assert 'TEST Yeni Kişi' in loc('[name=worker]').inner_text()
    assert not errors,errors
    print('PASS opt-in directory')
    p.evaluate("""async()=>{
        const db=await import('./js/db.js');
        await db.saveNew('vehicles',{active:true,name:'Makine 02',type:'Kamyon'},'TEST');
        await (await import('./js/enterprise-db.js')).saveSupplier({name:'TEST Lastik',type:'Servis'});
    }""")
    def image(color):
        return p.evaluate("""color=>{const c=document.createElement('canvas'),ctx=c.getContext('2d');
        ctx.fillStyle=color;ctx.fillRect(0,0,300,150);return c.toDataURL('image/jpeg').split(',')[1]}""",color)
    assert rpc({'fn':'operations','photo':[image('red'),image('blue')]})=='ok'
    pick('filter','new')
    p.click('[data-load]')
    p.wait_for_selector('text=TEST signed')
    review('TEST signed')
    assert loc('[data-photo] img').count()==2
    assert loc('[name=type]').is_visible()
    pick('type','Hafriyat Nakliye')
    save()
    assert len([w for w in records('work_records') if w['quantity']==7])==1
    assert len(records('attachments'))==3
    review('TEST own')
    save()
    review('TEST card')
    assert loc('[data-post]').is_disabled()
    loc('[name=reason]').fill('TEST farklı fiş 42')
    save()
    review('TEST credit')
    assert loc('[data-post]').is_disabled()
    pick('supplier')
    shot('credit')
    save()
    invoice,=records('payables')
    assert invoice['gross_total']==2350 and invoice['kdv_unknown'] and invoice['vehicle_id']
    expenses=[e for e in records('expense_records') if e['amount']==1250]
    assert len(expenses)==2 and all(e['vehicle_id'] for e in expenses)
    assert next(e for e in expenses if e['payment_method']=='Personel Ödedi')['reimbursement_status']=='Bekliyor'
    assert not errors,errors
    print('PASS two work attachments, reviewed similar expenses, vehicle link, unpaid supplier bill once')
    assert rpc({'fn':'work_cash'})=='ok'
    p.click('[data-load]')
    p.wait_for_selector('text=TEST 179')
    review('2.500,25 TL')
    assert not loc('[data-post]').is_enabled()
    assert 'Önce bağlı işi' in loc('[data-summary]').inner_text()
    p.click('[data-list-back]')
    review('TEST 179')
    save()
    linked,=[w for w in records('work_records') if w['unit']=='Adet']
    assert linked['quantity']==2 and not linked['price_snapshot']
    review('2.500,25 TL')
    assert loc('[name=customer]').input_value()==linked['customer_id']
    pick('customer',next(c['id'] for c in records('customers') if c['name']=='TEST Sahibi'))
    assert not loc('[data-post]').is_enabled()
    pick('customer',linked['customer_id'])
    shot('cash179')
    save()
    received,=[c for c in records('cash_records') if c['amount']==2500.25]
    assert received['cash_status']=='TESLIM_BILDIRILDI'
    assert received['customer_id']==linked['customer_id'] and received['personnel_id']==linked['personnel_id']
    m,=[m for m in records('cari_movements') if m['ref_id']==received['id']]
    assert m['amount']==-2500.25
    p.evaluate("location.hash='#/kasa'")
    p.locator('[data-next="'+received['id']+'"]').click()
    p.wait_for_function('''async id=>(await (await import('./js/db.js')).get('cash_records',id)).cash_status==='KASAYA_TESLIM_EDILDI' ''',arg=received['id'])
    assert len([m for m in records('cari_movements') if m['ref_id']==received['id']])==1
    assert not errors,errors
    print('PASS linked Adet, wrong customer blocked, manager handover, one ledger entry')
try:
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
        page=browser.new_page(service_workers='block',viewport={'width':360,'height':800},timezone_id='Europe/Istanbul')
        try: run(page)
        except Exception:
            print(page.locator('body').inner_text()[:900])
            raise
finally:
    httpd.shutdown()
    proc.terminate()
    proc.wait()
