"""Local synthetic customer follow-up, real IDB. No external share or production access."""
import sys, uuid
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

base=sys.argv[1].rstrip('/')+'/'
assert urlparse(base).hostname in ('localhost','127.0.0.1')
out=Path(sys.argv[2])
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as w:
    b=w.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    c=b.new_context(viewport={'width':360,'height':800},locale='tr-TR',timezone_id='Europe/Istanbul',service_workers='block')
    c.add_init_script("""localStorage.setItem('sp_role','boss');
        window.open=url=>window.opened=url;
        Object.defineProperty(navigator,'share',{value:undefined});
        Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copied=text}});""")
    c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
    p=c.new_page()
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.set_default_timeout(20000)
    app=base+'index.html?db=TEST_ar_'+uuid.uuid4().hex[:12]
    p.goto(app+'#/daha')
    p.wait_for_selector('#screen[data-view-ready="1"]')
    today=p.evaluate("""async()=>{
      const db=await import('./js/db.js'),core=await import('./js/core.js'),today=core.todayStr();
      const put=(s,row)=>db.put(s,{...core.newRecord({}),...row});
      const notes={};
      for (const [id,name,amount,days,promise] of [
        ['a','TEST Akasya Yapı',12500,-5,5000],['b','TEST Irmak',30000,0,30000],
        ['c','TEST Sanayi',8000,4,8000],['d','TEST Doğu',2450,null,null],
        ['e','TEST Yeni',0,-8,250],['f','TEST Batı',700,10,700]]) {
        await put('customers',{id,name,phone:'05000000000'});
        if(amount) await put('cari_movements',{id:'m'+id,customer_id:id,amount,date:core.addDays(today,-10),type:'Duzeltme',note:'TEST_IC_NOT'});
        if(promise)notes[id]={promise_date:core.addDays(today,days),promise_amount:promise,note:'TEST_OZEL'};
      }
      await put('cari_movements',{id:'mp',customer_id:'a',amount:-500,date:today,type:'Tahsilat'});
      await put('cash_records',{id:'k',customer_id:'a',cash_type:'Müşteriden Para Alındı',amount:500,date:today,cash_status:'PERSONELDE'});
      await db.metaSet('collect_notes',notes);
      return today;
    }""")
    def snapshot():
        return p.evaluate("async()=>JSON.stringify(await (await import('./js/db.js')).dumpAll())")
    def notes():
        return p.evaluate("async()=>await (await import('./js/db.js')).metaGet('collect_notes')")
    def fit():
        for width in [320,412,360]:
            p.set_viewport_size({'width':width,'height':800})
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),(p.url,width)
    before=snapshot()
    old=notes()
    p.goto(app+'#/finans')
    p.click('[data-collection-entry]')
    p.wait_for_selector('[data-ar-row=a]')
    fit()
    p.screenshot(path=out/'takip.png')
    assert '53.150,00' in p.inner_text('[data-ar-summary]')
    for key,ids in [('late','a'),('today','b'),('soon','c'),('later','f'),('undated','ad'),('review','e')]:
        p.click('[data-ar-group='+key+']')
        assert sorted(p.locator('[data-ar-row]').evaluate_all('els=>els.map(e=>e.dataset.arRow)'))==list(ids),key
    p.click('[data-ar-row=e]')
    p.wait_for_selector('[data-pclear]')
    assert notes()==old and not p.query_selector('[data-msg]')
    p.click('[data-pclear]')
    p.click('[data-x="0"]')
    assert notes()==old
    p.click('[data-pclear]')
    p.click('[data-x="1"]')
    p.wait_for_selector('[data-pclear]',state='detached')
    assert notes()['e']=={'note':'TEST_OZEL'}
    p.goto(app+'#/tahsilat')
    p.fill('[data-ar-search]','akasya')
    assert p.locator('[data-ar-row]').count()==1
    p.click('[data-ar-row=a]')
    p.wait_for_selector('[data-ar-held]')
    fit()
    p.screenshot(path=out/'musteri.png')
    assert '12.000,00' in p.inner_text('.ar-balance')
    p.click('[data-share]')
    p.wait_for_function('()=>!!window.copied')
    p.click('[data-wa]')
    p.wait_for_function('()=>!!window.opened')
    assert p.evaluate("()=>!window.copied.includes('TEST_') && window.opened.startsWith('https://wa.me/')")
    assert notes()['a']==old['a']
    p.click('[data-sent]')
    p.click('[data-x="1"]')
    p.wait_for_function("()=>document.querySelector('[data-reminder-day]')?.textContent.includes('Son işaretleme')")
    assert notes()['a']['reminded_at']
    p.click('[data-ar-promise] summary')
    p.fill('[data-pamt]','1.500,25')
    p.fill('[data-pdate]',today)
    p.click('[data-psave]')
    p.wait_for_function("()=>document.querySelector('[data-pamt]')?.value==='1500,25'")
    assert notes()['a']['promise_amount']==1500.25
    p.click('[data-ar-promise] summary')
    p.evaluate("""async()=>{const db=await import('./js/db.js'),n=await db.metaGet('collect_notes');n.a.note='TEST_ESZAMANLI';await db.metaSet('collect_notes',n)}""")
    p.fill('[data-pamt]','450')
    p.click('[data-psave]')
    p.get_by_text('Kayıtlar değişti.',exact=False).wait_for()
    assert notes()['a']['note']=='TEST_ESZAMANLI'
    p.click('[data-ar-cash]')
    p.wait_for_selector('select[name=customer_id]')
    assert p.input_value('select[name=customer_id]')=='a'
    assert not p.input_value('input[name=amount]')
    assert p.input_value('[name=cash_type]')=='Müşteriden Para Alındı'
    assert before==snapshot()
    assert not errors,errors
    print('PASS six groups, 320/360/412 px, partial receipt, closed promise, safe copy/share, explicit mark, concurrent note, cash hand-off, accounting unchanged')
    p.fill('input[name=amount]','10750')
    p.evaluate('()=>{const x=document.querySelector("[data-save]");x.click();x.click()}')
    p.wait_for_function("()=>location.hash==='#/finans/kasa'")
    p.goto(app+'#/tahsilat/a')
    p.wait_for_selector('[data-msg]')
    assert '1.250,00' in p.inner_text('.ar-balance')
    now=p.evaluate("async()=>await (await import('./js/db.js')).dumpAll()")
    assert len([i for i in now['cash_records'] if i['customer_id']=='a'])==2
    assert notes()['a']['promise_amount']==1500.25
    assert 'kontrol edilmeli' in p.inner_text('#screen')
    p.goto(app+'#/tahsilat')
    p.wait_for_selector('[data-ar-row=a]')
    p.click('[data-ar-group=review]')
    assert '1.250,00' in p.inner_text('[data-ar-summary]')
    print('PASS customer 12,000 - 10,750 = 1,250, one additional receipt after double tap, 1,500.25 promise preserved for review')
    assert not errors,errors
    b.close()
