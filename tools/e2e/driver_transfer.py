"""Clean driver transport: real signed packets/IDB/service worker, synthetic data, native share mocked."""
import io,base64
from PIL import Image
from playwright.sync_api import sync_playwright
U='http://localhost:8841/'
def photo(name,color):
 f=io.BytesIO();Image.new('RGB',(200,250),color).save(f,'JPEG');return {'name':name,'mimeType':'image/jpeg','buffer':f.getvalue()}
photos=[photo('one.jpg','green'),photo('two.jpg','blue')]
MOCK="""window.__shares=[];window.__mode='ok';navigator.canShare=()=>true;navigator.share=d=>{if(window.event?.type!=='click'||!window.event.target.matches('[data-driver-share-text]'))throw Error('native call lost click');if(window.__mode==='cancel')return Promise.reject(new DOMException('cancel','AbortError'));return Promise.all((d.files||[]).map(async f=>({name:f.name,mimeType:f.type,base64:btoa(String.fromCharCode(...new Uint8Array(await f.arrayBuffer())))}))).then(files=>window.__shares.push({text:d.text,files}));};"""
def prepare_files(dp):
 dp.locator('[data-driver-files-prepare]').evaluate('(e)=>e.closest("details").open=true')
 dp.click('[data-driver-files-prepare]')
 dp.wait_for_function("() => !document.querySelector('[data-driver-share-go]').disabled")
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);boss=b.new_context(viewport={'width':360,'height':800});boss.add_init_script("try{localStorage.setItem('sp_role','boss')}catch(e){}")
 pg=boss.new_page();errors=[];calls=[];pg.on('pageerror',lambda e:errors.append(str(e)));pg.route('https://generativelanguage.googleapis.com/**',lambda r:(calls.append(r.request.url),r.abort()))
 pg.goto(U);pg.evaluate('async()=>await navigator.serviceWorker.ready');pg.wait_for_timeout(1000)
 fixture=pg.evaluate('''async()=>{const db=await import('./js/db.js'),D=await import('./js/driver-core.js'),S=await import('./js/security.js');const c=await db.saveNew('customers',{name:'TEST Çatıcı'},'test'),v=await db.saveNew('vehicles',{name:'TEST Manitou'},'test'),p=await db.saveNew('personnel',{name:'TEST Soner',active:true},'test'),link=await S.newDriverLink({pid:p.id,name:p.name});return {person:p.id,url:'sofor.html?k='+await D.pack({...D.driverConfig(await db.dumpAll(),{personnel_id:p.id,vehicle_id:v.id}),...link.forDriver})}}''')
 driver=b.new_context(viewport={'width':360,'height':800});driver.add_init_script(MOCK);dp=driver.new_page();dp.on('pageerror',lambda e:errors.append(str(e)));dp.goto(U+fixture['url']);dp.wait_for_selector('[data-cid]');dp.select_option('[data-cid]',index=1);dp.click('[data-wt="Makine Çalışması"]');dp.fill('[data-k=q]','1');dp.fill('[data-k=note]','TEST Çatı işi');dp.fill('[data-k=cash]','2500');dp.set_input_files('[data-photo]',photos);dp.wait_for_function("() => !document.querySelector('[data-add]').disabled");dp.click('[data-add]');dp.wait_for_selector('[data-save-result]');dp.click('[data-send]');dp.wait_for_selector('[data-driver-share-text]',state='attached');prepare_files(dp)
 assert not dp.locator('[data-driver-share-text]').is_disabled();assert dp.locator('[data-driver-share] .driver-share-panel').evaluate('(e)=>e.scrollWidth<=e.clientWidth')
 dp.evaluate("window.__mode='cancel'");dp.locator('[data-driver-share-text]').evaluate('(e)=>e.closest("details").open=true');dp.click('[data-driver-share-text]');dp.wait_for_function("() => document.querySelector('[data-driver-share-status]').textContent.includes('iptal')");assert dp.evaluate("!JSON.parse(localStorage.getItem('sp_driver_entries'))[0].sent")
 dp.evaluate("window.__mode='ok'");dp.locator('[data-driver-share-text]').evaluate('(e)=>e.closest("details").open=true');dp.click('[data-driver-share-text]');dp.wait_for_function("() => window.__shares.length===1");packet=dp.evaluate('window.__shares[0]');assert 'SP1:' not in packet['text'];assert 'TEST Çatı işi' in packet['text'];assert len(packet['files'])==3
 incoming=[{'name':f['name'],'mimeType':f['mimeType'],'buffer':base64.b64decode(f['base64'])} for f in packet['files']];assert incoming[0]['name'].endswith('.sahapro.txt');assert b'SP1:' in incoming[0]['buffer']
 print('PASS clean native share has readable caption without SP1, original signed code in attachment, two ordered photos; cancel preserves pending row',flush=True)
 def page():
  pg.goto(U+'index.html#/akilli-asistan');pg.reload();pg.wait_for_selector('[data-photos]')
 def preview(fs):
  page();pg.set_input_files('[data-photos]',fs);pg.fill('[data-msg]',packet['text']);pg.click('[data-ask]');pg.wait_for_selector('[data-kind=work]')
 preview(incoming);assert pg.locator('[data-kind=work]').count()==1;assert pg.locator('[data-kind=collection]').count()==1;assert not pg.locator('[data-kind=collection] [data-pick]').is_checked();assert 'Şoför aktarımı' in pg.inner_text('[data-thumbs]');pg.locator('[data-kind=work] [data-pick]').check();pg.locator('[data-kind=collection] [data-pick]').check();pg.click('[data-save]');pg.wait_for_function("() => !document.querySelector('[data-kind=work]')")
 counts=pg.evaluate("async()=>{const d=await import('./js/db.js');return {w:await d.listActive('work_records'),c:await d.listActive('cash_records'),a:await d.getAll('attachments')}}")
 assert len(counts['w'])==len(counts['c'])==1;assert counts['c'][0]['amount']==2500 and counts['c'][0]['personnel_id']==fixture['person'];assert len(counts['a'])==2;assert sorted(a.get('name') for a in counts['a'])==sorted(x['name'] for x in incoming[1:]),counts['a']
 preview(incoming);pg.locator('[data-kind=work] [data-pick]').check();pg.locator('[data-kind=collection] [data-pick]').check();pg.click('[data-save]');pg.wait_for_timeout(600);assert pg.evaluate("async()=>(await(await import('./js/db.js')).listActive('work_records')).length")==1
 print('PASS file picker imports signed job/cash and only the two photos without Gemini; reimport has no duplicate work/cash',flush=True)
 # Strict format errors do not fall back to free-text AI reading.
 page();pg.set_input_files('[data-photos]',{'name':'broken.sahapro.txt','mimeType':'text/plain','buffer':b'broken'});pg.click('[data-ask]');pg.wait_for_timeout(300);assert pg.locator('[data-kind=work]').count()==0
 pg.set_input_files('[data-photos]',[incoming[0],incoming[0]]);pg.click('[data-ask]');pg.wait_for_timeout(300);assert pg.locator('[data-kind=work]').count()==0
 bad=dict(incoming[0]);raw=bad['buffer'].decode();raw=raw[:-1]+('A' if raw[-1]!='A' else 'B');bad['buffer']=raw.encode();pg.set_input_files('[data-photos]',[bad,*incoming[1:]]);pg.click('[data-ask]');pg.wait_for_timeout(700);assert pg.locator('[data-kind=work]').count()==0;assert pg.evaluate("async()=>(await(await import('./js/db.js')).listActive('cash_records')).length")==1
 print('PASS corrupt format, multiple transfer files and altered signature are rejected without AI fallback or new records',flush=True)
 # Actual service-worker routing must not confuse the transfer text file with a WhatsApp chat export.
 def submit_share(data):
  pg.evaluate('''data=>{const form=document.createElement('form');form.action=new URL('./share-target',location.href).href;form.method='POST';form.enctype='multipart/form-data';const text=document.createElement('input');text.name='text';text.value=data.text||'';form.append(text);const input=document.createElement('input');input.type='file';input.name='photos';input.multiple=true;const dt=new DataTransfer();for(const f of data.files){const bytes=Uint8Array.from(atob(f.base64),c=>c.charCodeAt(0));dt.items.add(new File([bytes],f.name,{type:f.mimeType}));}input.files=dt.files;form.append(input);document.body.append(form);form.submit();}''',data)
 submit_share(packet);pg.wait_for_url('**#/akilli-asistan?shared=1');pg.wait_for_selector('[data-photos]');pg.wait_for_function("() => document.querySelector('[data-thumbs]')?.textContent.includes('Şoför aktarımı')");assert 'Şoför aktarımı' in pg.inner_text('[data-thumbs]');pg.click('[data-ask]');pg.wait_for_selector('[data-kind=work]');assert pg.locator('[data-kind=work]').count()==1
 submit_share({'files':[{'name':'sohbet.txt','mimeType':'text/plain','base64':base64.b64encode(b'[20.10.2026 12:00] TEST: mesaj').decode()}]});pg.wait_for_url('**#/whatsapp-toplu?shared=1')
 # Bounds and unsupported native files disable clean mode without a lossy text-only send.
 dp.evaluate("navigator.canShare=()=>false");dp.click('[data-shared]>summary');dp.click('[data-sendone]');dp.wait_for_selector('[data-driver-share-text]',state='attached');prepare_files(dp);assert dp.locator('[data-driver-share-text]').is_disabled();assert not dp.locator('[data-driver-share-go]').is_disabled();dp.click('[data-driver-share-cancel]')
 dp.evaluate('''async bytes=>{const e=JSON.parse(localStorage.getItem('sp_driver_entries'))[0],cfg=JSON.parse(localStorage.getItem('sp_driver_cfg')),D=await import('./js/driver-core.js'),R=await import('./js/driver-share-ui.js');navigator.canShare=()=>true;const files=Array.from({length:20},(_,i)=>new File([new Uint8Array(bytes)],i+'.jpg',{type:'image/jpeg'}));const packet={rows:[e],files,text:await D.driverMessage([e],cfg),bytes:80,remaining:0,snapshots:[[e.id,JSON.stringify(e)]]};window.__review=R.reviewDriverPacket({packet,cfg,entryLine:D.entryLine,readEntries:()=>[e],readConfig:()=>cfg,root:document.querySelector('#screen')});}''',list(photos[0]['buffer']));dp.wait_for_selector('[data-driver-share-text]',state='attached');prepare_files(dp);assert dp.locator('[data-driver-share-text]').is_disabled();dp.locator('[data-driver-share-text]').evaluate('(e)=>e.closest("details").open=true');assert 'dosya sınırı' in dp.inner_text('[data-driver-share]');dp.click('[data-driver-share-cancel]')
 print('PASS unsupported clean mode and 20-photo-plus-transfer boundary are explicit; classic option remains available',flush=True)
 assert not errors,errors;assert not calls,calls
 print('PASS real service worker routes driver file to Assistant and ordinary chat text to WhatsApp bulk; no browser errors or Gemini calls',flush=True)
 b.close()
