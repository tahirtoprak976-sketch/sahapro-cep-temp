"""No bundled browser cache; delayed gate and repeated real PIN-protected navigation."""
import json,os,sys,uuid
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from support.browser_runtime import launch_chromium,open_assistant
base=(sys.argv[1] if len(sys.argv)>1 else 'http://localhost:8841/').rstrip('/')+'/'
assert urlparse(base).hostname in ('localhost','127.0.0.1')
PIN='482917'
with sync_playwright() as p:
    browser=launch_chromium(p)
    # Deterministic contract fixture: the overlay's data-msg is not the composer.
    c=browser.new_context();page=c.new_page();requests=[]
    fixture="""<html><body><main id="screen"></main><script>
    setTimeout(()=>{const gate=document.createElement('div');gate.id='lock-root';
    gate.innerHTML='<input data-pw><button data-go-un>Open</button><div data-msg>PIN only</div>';
    document.body.append(gate);gate.querySelector('button').onclick=()=>{
      if(gate.querySelector('input').value!=='482917')return;
      gate.remove();const root=document.querySelector('#screen');
      root.innerHTML='<textarea data-msg></textarea><button data-ask>Read</button>';root.dataset.viewReady='1';
    };},300);</script></body></html>"""
    def route(r):requests.append(r.request.url);r.fulfill(status=200,content_type='text/html',body=fixture)
    page.route('**/index.html',route)
    open_assistant(page,base,PIN)
    assert len(requests)==1,'Readiness must not reload or retry'
    assert page.locator('#lock-root').count()==0
    assert page.locator('#screen textarea[data-msg]').count()==1
    c.close()
    # Actual application: real PIN hashing/check, no model request and no Save.
    c=browser.new_context(service_workers='block');c.add_init_script("localStorage.setItem('sp_role','boss')")
    page=c.new_page();errors=[];calls=[];page.on('pageerror',lambda e:errors.append(str(e)))
    c.route('https://generativelanguage.googleapis.com/**',lambda r:(calls.append(r.request.url),r.abort()))
    database='TEST_runtime167_'+uuid.uuid4().hex
    url=base+'index.html?db='+database
    page.goto(url+'#/akilli-asistan');page.wait_for_selector('#screen[data-view-ready="1"] textarea[data-msg]')
    page.evaluate("""async pin=>{const db=await import('./js/db.js'),s=await import('./js/security-core.js');await db.metaSet('sec_lock',{...(await s.hashSecret(pin)),idle_min:30,away_min:15})}""",PIN)
    before=page.evaluate("async()=>await(await import('./js/db.js')).dumpAll()")
    for n in range(10):
        open_assistant(page,base,PIN,database=database)
        assert not page.locator('#screen [data-ask]').is_disabled()
    assert page.evaluate("async()=>await(await import('./js/db.js')).dumpAll()")==before
    assert not calls and not errors,(calls,errors)
    print(json.dumps({'browser':browser.version,'executable':os.environ.get('CHROMIUM_PATH'),'bundledCacheRequired':False,'delayedGateSingleNavigation':True,'realPinNavigations':10,'businessWrites':0,'modelRequests':0,'pageErrors':errors}),flush=True)
    c.close();browser.close()
