"""Role selection and personnel tabs on an isolated mobile browser. TEST data only."""
import sys
import uuid
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

base = (sys.argv[1] if len(sys.argv)>1 else 'http://localhost:8841/').rstrip('/') + '/'
assert urlparse(base).hostname in ('localhost', '127.0.0.1')
db = '?db=TEST_access_' + uuid.uuid4().hex[:10]
app = base + 'index.html' + db
driver = base + 'sofor.html' + db
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    c = browser.new_context(viewport={'width':360,'height':800}, has_touch=True, is_mobile=True, service_workers='block')
    p = c.new_page()
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.set_default_timeout(10000)
    p.goto(app)
    p.click('[data-boss]')
    p.wait_for_url('**#/guvenlik')
    p.wait_for_selector('#screen[data-view-ready="1"]')
    pid = p.evaluate("""async()=>{
      const D=await import('./js/db.js');
      if(!(await D.openDB()).name.includes('TEST_'))throw Error('TEST database required');
      return (await D.saveNew('personnel',{name:'TEST Çalışan',active:true},'TEST')).id;
    }""")
    detail = app+'#/personel/'+pid
    def tabs():
        p.wait_for_selector('[data-hr-tab="7"]')
        assert p.locator('[data-hr-tab]').count()==8
        assert p.evaluate("localStorage.sp_role==='boss' && localStorage.sp_driver!=='1'")
    p.goto(detail)
    tabs()
    before = p.evaluate("async id=>JSON.stringify(await (await import('./js/db.js')).get('personnel',id))",pid)
    for suffix, selector in [('', '[data-link]'), ('&k='+'A'*45, 'text=Bağlantı açılamadı')]:
        p.goto(driver+suffix)
        p.wait_for_selector(selector)
        assert p.evaluate("localStorage.sp_role==='boss' && !localStorage.sp_driver"), 'Unlinked driver page overwrote owner role'
        p.goto(detail)
        tabs()
    # v3.10.62 wrote this flag before even checking for a driver link.
    p.evaluate("localStorage.setItem('sp_role','driver')")
    p.reload()
    p.wait_for_selector('[data-boss]')
    assert not p.locator('[data-hr-tab]').count()
    p.click('[data-boss]')
    tabs()
    assert before == p.evaluate("async id=>JSON.stringify(await (await import('./js/db.js')).get('personnel',id))",pid)
    p.click('[data-hr-tab="7"]')
    p.wait_for_selector('[data-hr-tab="7"][aria-pressed=true]')
    # A real driver connection must still block owner routes and require exit proof.
    key = p.evaluate("""async()=>{
      const D=await import('./js/driver-core.js'), S=await import('./js/security-core.js');
      return D.pack({v:1,p:['p','TEST Sürücü'],V:[['v','TEST Araç']],veh:'v',C:[['c','TEST Müşteri']],S:[],D:[],E:[],Q:[],ts:1,xk:await S.hashSecret('81237694')})
    }""")
    p.goto(driver+'&k='+key)
    p.wait_for_selector('[data-cid]')
    assert p.evaluate("localStorage.sp_role==='driver' && localStorage.sp_driver==='1'")
    p.goto(detail)
    p.wait_for_url('**#/sofor')
    p.wait_for_selector('[data-cid]')
    assert not p.locator('[data-hr-tab],[data-boss]').count()
    p.evaluate("localStorage.removeItem('sp_driver')")
    p.goto(detail)
    p.click('[data-boss]')
    p.wait_for_selector('input[type=password]')
    assert p.evaluate("localStorage.sp_role==='driver'")
    assert not p.locator('[data-hr-tab]').count()
    assert not errors, errors
    browser.close()
    print('PASS · 8 tabs, no role loss, explicit recovery, personnel unchanged, real driver and exit lock preserved')
