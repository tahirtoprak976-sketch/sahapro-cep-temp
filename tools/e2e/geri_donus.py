from support.browser_runtime import launch_chromium
from support.synthetic_catalog import install_catalog
# GERÇEK geri dönüş testi: v3.9.05 ile veri üret → AYNI adreste dosyaları v3.9.04 (canlıdaki, 1eaebf1) ile değiştir →
# tarayıcı güncellemesi → eski kodun yeni veriyle davranışı; sonra yeniden v3.9.05'e ileri dönüş. (Test verisi, yerel sunucu.)
import re, os, sys, shutil, subprocess, socket, time, tempfile, json, io, tarfile
from playwright.sync_api import sync_playwright
from support.history_fixture import require_git_ref
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OLD_REF = os.environ.get("OLD_REF", "1eaebf1")
require_git_ref(ROOT, OLD_REF)
W = tempfile.mkdtemp(prefix="sahapro_geri_"); APP = W + "/app"
def put_new():
    if os.path.exists(APP): shutil.rmtree(APP)
    shutil.copytree(ROOT, APP, ignore=shutil.ignore_patterns(".git", "tests", "tools", "docs", "reports", "research_notes"), copy_function=shutil.copyfile)
def put_old():
    if os.path.exists(APP): shutil.rmtree(APP)
    os.makedirs(APP)
    tar = subprocess.run(["git", "archive", OLD_REF], cwd=ROOT, capture_output=True, check=True).stdout
    with tarfile.open(fileobj=io.BytesIO(tar)) as t: t.extractall(APP, filter='data')
    now = time.time()
    for dp, _, fs in os.walk(APP):
        for f in fs: os.utime(os.path.join(dp, f), (now, now))
put_new()
s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
server_code = """
import sys
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
class TestServer(ThreadingHTTPServer):
    request_queue_size = 256
TestServer(('127.0.0.1', int(sys.argv[1])), SimpleHTTPRequestHandler).serve_forever()
"""
srv = subprocess.Popen([sys.executable, "-c", server_code, str(port)], cwd=W, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
for attempt in range(100):
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.1):
            break
    except OSError:
        if srv.poll() is not None or attempt == 99:
            raise RuntimeError("Historical TEST server did not start")
        time.sleep(0.05)
U = f"http://localhost:{port}/app/"
FAIL = []; NOTE = []
def check(c, m):
    print(("  ✓ " if c else "  ✗ ") + m)
    if not c: FAIL.append(m)
def note(m): print("  ⚠ " + m); NOTE.append(m)
def switch(pg, label):
    # Kullanıcının yaptığı gibi: güncelleme bulunur → "Güncelle" (bekleyen çalışana SKIP_WAITING) → uygulama yeniden açılır
    with open(APP + "/sw.js") as worker:
        expected_cache = re.search(r'const CACHE\s*=\s*"([^"]+)"', worker.read()).group(1)
    pg.evaluate("async()=>{const registration=await navigator.serviceWorker.getRegistration();await registration.update()}")
    deadline = time.monotonic() + 45
    while True:
        switched = pg.evaluate("""async expected=>{
            const registration=await navigator.serviceWorker.getRegistration();
            registration?.waiting?.postMessage({type:'SKIP_WAITING'});
            const appCaches=(await caches.keys()).filter(key=>key.startsWith('sahapro-solo-v'));
            return appCaches.length===1&&appCaches[0]===expected&&
                !!navigator.serviceWorker.controller&&registration?.active?.state==='activated';
        }""", expected_cache)
        if switched:
            break
        if time.monotonic() >= deadline:
            raise AssertionError(f"{label}: expected active cache {expected_cache}, found {pg.evaluate('caches.keys()')}")
        pg.wait_for_timeout(150)
    pg.reload()
    pg.wait_for_function("()=>!!navigator.serviceWorker.controller")
    print(f"     {label}: Güncelle → etkin")
    v = pg.evaluate("(async()=>(await import('./js/core.js')).APP_VERSION)()")
    caches = pg.evaluate("caches.keys()")
    print(f"     {label}: yüklenen sürüm {v} · önbellekler {caches}")
    return v, caches
try:
    with sync_playwright() as p:
        b = launch_chromium(p); ctx = b.new_context(); ctx.add_init_script("try{localStorage.setItem('sp_role','boss')}catch(e){}")
        pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        install_catalog(pg,U)
        pg.goto(U + "index.html"); pg.wait_for_function("()=>!!navigator.serviceWorker.controller")
        v0 = pg.evaluate("(async()=>(await import('./js/core.js')).APP_VERSION)()")
        print("1) v3.9.05 ile veri:", v0)
        made = pg.evaluate("""async()=>{const db=await import('./js/db.js');const sec=await import('./js/security.js');const dc=await import('./js/driver-core.js');const u=await import('./js/undo.js');const b=await import('./js/backup.js');const bc=await import('./js/backup-crypt.js');
          const k=await db.saveNew('customers',{name:'Kaya'},'t');const v=(await db.listActive('vehicles'))[0];const pid=(await db.listActive('personnel'))[0].id;
          // işlem kimlikli iş
          const op={id:await db.opHash({m:'test',row:'#0'}),hash:await db.opHash({q:3})};
          const w1=await db.saveNew('work_records',{date:'2026-10-15',customer_id:k.id,vehicle_id:v.id,work_type:'Kazı',quantity:3,unit:'Saat'},'t',{op});
          // imzalı şoför kaydı (doğrulanmış) + imzalı içerik snapshot'ı
          const {forDriver}=await sec.newDriverLink({pid,name:'Şoför',vid:v.id});
          const msg=await dc.driverMessage([{id:'drv-1',k:'w',date:'2026-10-15',vid:v.id,cid:k.id,wt:'Hafriyat Nakliye',q:4,u:'Sefer',dfs:'DF-9',rcv:'Ali',sgt:new Date().toISOString()}],{...dc.driverConfig(await db.dumpAll(),{personnel_id:pid,vehicle_id:v.id}),lid:forDriver.lid,ls:forDriver.ls});
          const pl=await dc.extractPayloads(msg);await sec.checkPayloads(pl,await db.dumpAll());const pp=dc.payloadsToPlan(pl,await db.dumpAll());
          const w2=await db.saveNew('work_records',{date:'2026-10-15',customer_id:k.id,vehicle_id:v.id,personnel_id:pid,work_type:'Hafriyat Nakliye',quantity:4,unit:'Sefer',driver_entry_id:'drv-1',digital_slip_no:'DF-9',slip_signed_at:pp.meta[0].digital.signed_at,slip_signed_content:pp.meta[0].digital.signed},'t');
          // geri alma planı (kısmi işlem)
          const s0=u.beginUndo(db);await s0.db.saveNew('customers',{name:'Yarım Kart'},'t');await u.saveUndo(db,s0,'yarım');
          await db.metaSet('gemini_daily_limit',50);
          // parçalı yedek
          const parts=await b.backupParts(db,{encrypted:true,budget:100000});const out=[];
          for await(const x of parts){const by=await bc.encodeBackup(x,'Pw-1234');let s='';for(let i=0;i<by.length;i+=8192)s+=String.fromCharCode(...by.subarray(i,i+8192));out.push(btoa(s));}
          return {w1:w1.id,w2:w2.id,k:k.id,v:v.id,parts:out,unsigned:await dc.driverMessage([{id:'drv-x',k:'w',date:'2026-10-15',vid:v.id,cid:k.id,wt:'Hafriyat Nakliye',q:9,u:'Sefer'}],dc.driverConfig(await db.dumpAll(),{personnel_id:pid,vehicle_id:v.id}))}}""")
        print("     yedek parçası:", len(made["parts"]))
        snap="""async()=>{const db=await import('./js/db.js'),s=await db.readSnapshot({meta:true,drafts:true,attachments:true});delete s.captured_at;for(const a of s.attachments||[])if(a.blob){a.bytes=Array.from(new Uint8Array(await a.blob.arrayBuffer()));delete a.blob;}return s}"""
        before=pg.evaluate(snap)
        put_old();v1,c1=switch(pg,'unsupported old binary')
        check('v3.9.04' in v1,'real historical assets loaded')
        denied=pg.evaluate("async()=>{try{await(await import('./js/db.js')).getAll('work_records');return false}catch(e){return e.name==='VersionError'}}")
        check(denied,'old DB API refuses schema8 instead of lowering its version')
        # No old app startup/owner bootstrap on the clean profile: only a static asset.
        c2=b.new_context();p2=c2.new_page();p2.goto(U+'manifest.webmanifest')
        rejected=[]
        for x in made['parts']:
            rejected.append(p2.evaluate("""async b64=>{const B=await import('./js/backup.js'),C=await import('./js/backup-crypt.js');try{const obj=await C.decodeBackup(Uint8Array.from(atob(b64),c=>c.charCodeAt(0)),async()=>'Pw-1234');await B.restoreBackup(await import('./js/db.js'),obj);return false}catch(e){return /sürüm|version|uyumlu|yedek|format/i.test(String(e.message))}}""",x))
        check(all(rejected),'old binary rejects every newer-schema backup part; no conversion or writes')
        c2.close()
        put_new();v2,c2s=switch(pg,'return to supported candidate')
        check(v2==v0,'candidate restored through real service worker update')
        after=pg.evaluate(snap)
        check(after==before,'all records/meta/drafts/original attachments unchanged across refused downgrade and return')
        forged=pg.evaluate("""async ids=>{const db=await import('./js/db.js');try{await db.saveNew('work_records',{date:'2026-10-15',customer_id:ids.k,vehicle_id:ids.v,work_type:'Kazı',quantity:2,unit:'Saat',driver_entry_id:'TEST-forged-driver',source:'şoför'},'TEST');return false}catch{return true}}""",made)
        check(forged and pg.evaluate(snap)==after,'unverified driver ID still rejected without business writes')
        undo=pg.evaluate("""async ids=>{const db=await import('./js/db.js');await(await import('./js/undo.js')).applyUndo(db);return !(await db.listActive('customers')).some(r=>r.name==='Yarım Kart')&&!!await db.get('work_records',ids.w1)&&!!await db.get('work_records',ids.w2)}""",made)
        check(undo,'owned write receipt survives return; undo removes only its own TEST card')
        check(not errs,f'no uncaught browser errors: {errs}')
        b.close()
finally:
    srv.terminate(); shutil.rmtree(W, ignore_errors=True)
print("\nSONUÇ:", "BAŞARILI" if not FAIL else f"{len(FAIL)} SORUN", "· geri dönüş bedeli:", len(NOTE), "madde")

if FAIL: raise SystemExit(1)
