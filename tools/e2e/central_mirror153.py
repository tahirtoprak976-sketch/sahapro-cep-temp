"""Synthetic phone: full delta, binary files, offline, stale cursor and revocation."""
import argparse,hashlib,json,uuid,base64
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
ap=argparse.ArgumentParser();ap.add_argument('url');a=ap.parse_args();base=a.url.rstrip('/')+'/';assert urlsplit(base).hostname in ('localhost','127.0.0.1');head={'enabled':True,'revision':0,'source_sha256':'a'*64,'record_count':0,'file_count':0};calls=[];rows={};files={};plan=None;run_id=None;last_receipt=None;finish_fault=None
with sync_playwright()as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);c=b.new_context(viewport={'width':360,'height':820});c.add_init_script("localStorage.setItem('sp_role','boss')");p=c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 def route(r):
  global plan,head,run_id,last_receipt,finish_fault
  u=urlsplit(r.request.url)
  if '/data/remote-inbox/'in u.path:r.fulfill(status=404);return
  if u.hostname=='oumoklilsujvjikjvtwu.supabase.co':
   headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type'}
   if r.request.method=='OPTIONS':r.fulfill(status=204,headers=headers);return
   d=r.request.post_data_json
   if not u.path.endswith('/solo-live-mirror'):r.fulfill(headers=headers,json={'messages':[],'ok':True});return
   calls.append(d);action=d['action'];data=d['data'];result={}
   if action=='status':result=head
   elif action=='confirm':
    assert data['revision']==head['revision']and data['sha256']==head['source_sha256'];head['captured_at']=data['captured_at'];result=head
   elif action=='begin':
    run_id=data['id'];plan=json.loads(data['manifest']);assert hashlib.sha256(data['manifest'].encode()).hexdigest()==data['sha256'];assert len(plan['stores'])==51;assert 'TEST-SECRET-NOT-SHARED'not in data['manifest'];result={'records':[[v['store'],v['id']]for v in plan['records']if rows.get((v['store'],v['id']))!=v['sha256']],'files':[v['id']for v in plan['files']]};head['pending_hash']=data['sha256']
   elif action=='records':
    for v in data['rows']:assert hashlib.sha256(v['canonical_json'].encode()).hexdigest()==v['sha256'];assert 'TEST-SECRET-NOT-SHARED'not in v['canonical_json'];rows[(v['store'],v['id'])]=v['sha256']
   elif action=='file':
    raw=base64.b64decode(data['base64']);assert hashlib.sha256(raw).hexdigest()==data['sha256'];files[(data['file_id'],data['part'])]=raw
   elif action=='finish':
    assert data['id']==run_id
    if finish_fault=='before':
     finish_fault=None;r.fulfill(status=503,headers=headers,json={'error':'TEST before finish'});return
    if last_receipt and last_receipt['run_id']==run_id:
     r.fulfill(headers=headers,json={'ok':True,'result':last_receipt['head']});return
    for f in plan['files']:
     raw=b''.join(v for(k,i),v in sorted(files.items())if k==f['id']);assert len(raw)==f['bytes']and hashlib.sha256(raw).hexdigest()==f['sha256']
    head.update(revision=head['revision']+1,source_sha256=head.pop('pending_hash'),record_count=len(plan['records']),file_count=len(plan['files']),captured_at='2026-01-02T00:00:00.000Z');result=head
    last_receipt={**head,'head':dict(head),'run_id':run_id,'recovery':None}
    if finish_fault=='after':
     finish_fault=None;r.fulfill(status=503,headers=headers,json={'error':'TEST lost finish'});return
   elif action=='receipt':
    assert last_receipt and data['run_id']==last_receipt['run_id'];result=last_receipt
   r.fulfill(headers=headers,json={'ok':True,'result':result});return
  if u.netloc==urlsplit(base).netloc:r.continue_()
  else:r.abort()
 c.route('**/*',route);p.goto(base+'index.html?db=TEST_mirror153_'+uuid.uuid4().hex[:10]+'#/gecmis');p.wait_for_selector('#screen[data-view-ready="1"]');assert not calls
 p.click('[data-remote-enable]');p.wait_for_selector('[data-x="1"]');p.click('[data-x="1"]');p.wait_for_selector('[data-remote-code]');channel=p.input_value('[data-remote-code]').split('.')[1];p.wait_for_selector('#sheet-root .sheet',state='hidden')
 p.evaluate("""async channel=>{const d=await import('./js/db.js');await d.metaSet('TEST-secret153','TEST-SECRET-NOT-SHARED');await d.saveNew('customers',{name:'TEST live153 customer'},'TEST');const customer=(await d.getAll('customers')).find(c=>c.name==='TEST live153 customer');const vehicle=await d.saveNew('vehicles',{name:'TEST truck153',type:'Kamyonet'},'TEST');const work=await d.saveNew('work_records',{vehicle_id:vehicle.id,work_type:'Hafriyat Nakliye',date:'2026-01-02',customer_id:customer.id,quantity:3,unit:'Sefer',description:'TEST live153'},'TEST');await d.addAttachment('work',work.id,new File([new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,3,0,0,0,3,8,2,0,0,0,217,74,34,232,0,0,0,23,73,68,65,84,120,156,99,148,179,137,98,96,96,96,96,96,96,98,128,1,4,11,0,19,236,0,186,88,29,151,108,0,0,0,0,73,69,78,68,174,66,96,130])],'TEST-file153.png',{type:'image/png'}));await(await import('./js/secure-transfer-db.js')).putLiveAccess({channel,token:'A'.repeat(43),enabled:true,allow_writes:false,retries:[]});}""",channel)
 before=p.evaluate("async()=>JSON.stringify(await(await import('./js/db.js')).dumpAll())")
 def tick():return p.evaluate("async()=>await(await import('./js/central-mirror-runner.js')).checkCentralMirror()")
 tick();assert head['revision']==1, p.evaluate("async()=>({ready:document.querySelector('#screen')?.dataset.viewReady,visible:document.visibilityState,online:navigator.onLine,lock:!!document.querySelector('#lock-root'),unlocked:(await import('./js/security.js')).isSessionUnlocked(),risk:(await import('./js/update-safety.js')).updateRisk(document.querySelector('#screen')),authority:!!await(await import('./js/remote-approved-db.js')).remoteAuthority(),status:await(await import('./js/db.js')).metaGet('central_mirror_status_v1')})");assert any(d['action']=='file'for d in calls);assert p.evaluate("async()=>(await(await import('./js/db.js')).metaGet('central_mirror_status_v1')).state")=='verified';assert p.evaluate("async()=>JSON.stringify(await(await import('./js/db.js')).dumpAll())")==before
 sent=len(calls);tick();assert len(calls)==sent+2 and [x['action']for x in calls[sent:]]==['status','confirm'];assert head['revision']==1
 # Normal finish committed but response lost. New business data must not be resent as old run.
 p.evaluate("async()=>await(await import('./js/db.js')).saveNew('customers',{name:'TEST normal lost receipt'},'TEST')")
 finish_fault='after'
 try:tick()
 except Exception:pass
 assert head['revision']==2
 assert p.evaluate("async()=>!!(await(await import('./js/db.js')).metaGet('central_mirror_pending_v2'))")
 p.evaluate("async()=>await(await import('./js/db.js')).saveNew('customers',{name:'TEST new after finish'},'TEST')")
 sent=len(calls);tick();assert [v['action'] for v in calls[sent:]]==['status','receipt'];assert head['revision']==2
 assert p.evaluate("async()=>{const d=await import('./js/db.js');return (await d.metaGet('central_mirror_cursor_v1')).revision===2&&(await d.metaGet('central_mirror_pending_v2'))===null;}")
 # Same run can finish after a connection error before commit without reupload.
 finish_fault='before'
 try:tick()
 except Exception:pass
 assert head['revision']==2
 assert p.evaluate("async()=>!!(await(await import('./js/db.js')).metaGet('central_mirror_pending_v2'))")
 sent=len(calls);tick();assert [v['action'] for v in calls[sent:]]==['status','finish','receipt'];assert head['revision']==3
 assert p.evaluate("async()=>{const d=await import('./js/db.js');return (await d.metaGet('central_mirror_cursor_v1')).revision===3&&(await d.metaGet('central_mirror_pending_v2'))===null&&(await d.getAll('customers')).some(x=>x.name==='TEST new after finish');}")
 c.set_offline(True);sent=len(calls);tick();assert len(calls)==sent;c.set_offline(False)
 p.evaluate("localStorage.setItem('sp_driver','1')");sent=len(calls);tick();assert len(calls)==sent;p.evaluate("localStorage.removeItem('sp_driver')")
 head['revision']=99;head['source_sha256']='TEST-newer-server';p.evaluate("async()=>await(await import('./js/db.js')).saveNew('customers',{name:'TEST unsent change'},'TEST')");sent=len(calls)
 try:tick()
 except Exception:pass
 assert not any(x['action']in('begin','records','file','finish')for x in calls[sent:]);assert p.evaluate("async()=>(await(await import('./js/db.js')).metaGet('central_mirror_status_v1')).state")=='waiting'
 p.evaluate("async()=>await(await import('./js/live-access-runner.js')).stopLiveAccess()");sent=len(calls);tick();assert len(calls)==sent
 assert not errors,errors;assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1');print('mirror153 phone PASS: 51 stores and binary chunks; unchanged receipt; no business edits; no-op confirms fresh hash without new revision; offline/driver/stale cursor/revocation stop; no secret metadata;360px');b.close()
