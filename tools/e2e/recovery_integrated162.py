"""Actual integrated candidate: synthetic phone, mock server, lost finish and exact receipt."""
import argparse,uuid,hashlib,json
from datetime import datetime,timedelta,timezone
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
ap=argparse.ArgumentParser();ap.add_argument('url');a=ap.parse_args();base=a.url.rstrip('/')+'/'
assert urlsplit(base).hostname in ('localhost','127.0.0.1')
head={'enabled':True,'revision':19,'source_sha256':'b'*64,'record_count':1,'file_count':0}
calls=[];granted=False;run=None;receipt=None;review=None
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 c=b.new_context(viewport={'width':360,'height':820},service_workers='block')
 c.add_init_script("localStorage.setItem('sp_role','boss')")
 p=c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 def route(r):
  global head,run,receipt,review
  u=urlsplit(r.request.url)
  if u.netloc==urlsplit(base).netloc:
   if '/data/remote-inbox/' in u.path:r.fulfill(status=404)
   else:r.continue_()
   return
  if u.hostname!='oumoklilsujvjikjvtwu.supabase.co':r.abort();return
  headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type'}
  if r.request.method=='OPTIONS':r.fulfill(status=204,headers=headers);return
  if not u.path.endswith('/solo-live-mirror'):r.fulfill(headers=headers,json={'ok':True,'messages':[]});return
  d=r.request.post_data_json;action=d['action'];data=d['data'];calls.append(action)
  result={}
  if action=='status':result=head
  elif action=='recovery_review':
   assert hashlib.sha256(data['manifest'].encode()).hexdigest()==data['sha256'];assert data['cursor_revision']==18
   m=json.loads(data['manifest'])
   review={'status':'OWNER_REVIEW_REQUIRED','can_write':False,'primary_ready':False,'from_revision':18,'base_revision':19,'base_sha256':head['source_sha256'],'phone_sha256':data['sha256'],'diff_hash':'d'*64,'records':{'added':['TEST new'],'changed':[],'missing':[]},'files':{'added':[],'changed':[],'missing':[]}}
   result=review
  elif action=='recovery_grant':
   assert data['phone_hash']==review['phone_sha256'];assert data['reviewed_diff_hash']==review['diff_hash']
   if not granted:result={'state':'waiting_owner_grant'}
   else:
    expires=(datetime.now(timezone.utc)+timedelta(minutes=10)).isoformat()
    result={'state':'approved','grant':{'id':'00000000-0000-4000-8000-000000000123','channel':d['channel'],'device_id':device,'cursor_revision':18,'cursor_hash':'a'*64,'head_revision':19,'head_hash':'b'*64,'phone_hash':data['phone_hash'],'reviewed_diff_hash':'d'*64,'expires_at':expires}}
  elif action=='recovery_begin':
   run=data['begin'];assert run['base_revision']==19 and run['sha256']==review['phone_sha256'];assert data['grant_id']=='00000000-0000-4000-8000-000000000123'
   result={'records':[],'files':[]}
  elif action=='finish':
   assert data['id']==run['id'];m=json.loads(run['manifest'])
   head={'enabled':True,'revision':20,'source_sha256':run['sha256'],'record_count':len(m['records']),'file_count':len(m['files']),'captured_at':run['captured_at']}
   receipt={**head,'head':head,'run_id':run['id'],'recovery':{'grant_id':'00000000-0000-4000-8000-000000000123','cursor_revision':18,'cursor_hash':'a'*64,'head_revision':19,'head_hash':'b'*64,'phone_hash':run['sha256'],'reviewed_diff_hash':'d'*64}}
   r.fulfill(status=503,headers=headers,json={'error':'TEST lost finish'});return
  elif action=='receipt':assert receipt and data['run_id']==receipt['run_id'];result=receipt
  elif action=='confirm':assert data['revision']==head['revision'] and data['sha256']==head['source_sha256'];result=head
  else:raise AssertionError('Unexpected operation '+action)
  r.fulfill(headers=headers,json={'ok':True,'result':result})
 c.route('**/*',route)
 p.goto(base+'index.html?db=TEST_recovery162_'+uuid.uuid4().hex[:8]+'#/gecmis')
 p.wait_for_selector('#screen[data-view-ready="1"]')
 assert p.evaluate("async()=>(await import('./js/core.js')).APP_VERSION")=='SAHAPRO SOLO v3.10.62'
 p.click('[data-remote-enable]');p.wait_for_selector('[data-x="1"]');p.click('[data-x="1"]');p.wait_for_selector('[data-remote-code]')
 channel=p.input_value('[data-remote-code]').split('.')[1];p.wait_for_selector('#sheet-root .sheet',state='hidden')
 device=p.evaluate("""async channel=>{const d=await import('./js/db.js');await d.saveNew('customers',{name:'TEST preserved recovery'},'TEST');await d.metaSet('central_mirror_cursor_v1',{channel,revision:18,source_sha256:'a'.repeat(64)});await (await import('./js/secure-transfer-db.js')).putLiveAccess({channel,token:'A'.repeat(43),enabled:true,allow_writes:false,retries:[]});return d.metaGet('device_install_id');}""",channel)
 before=p.evaluate("async()=>JSON.stringify(await(await import('./js/db.js')).dumpAll())")
 p.reload();p.wait_for_selector('#screen[data-view-ready="1"]')
 def open_review():
  p.click('[data-recovery-open]');p.wait_for_selector('[data-recovery-review]')
  return p.locator('[data-recovery-review]')
 def start(view):
  view.get_by_role('checkbox').check();view.get_by_role('button',name='Kurtarmayı başlat').click()
 view=open_review();start(view);view.get_by_role('status').get_by_text('İşlem kesinleşmedi',exact=False).wait_for()
 assert 'recovery_begin' not in calls
 assert p.evaluate("async()=>!(await(await import('./js/db.js')).metaGet('central_mirror_pending_v2'))")
 granted=True;view=open_review();start(view);view.get_by_role('status').get_by_text('İşlem kesinleşmedi',exact=False).wait_for()
 assert head['revision']==20 and calls.count('recovery_begin')==1
 assert p.evaluate("async()=>!!(await(await import('./js/db.js')).metaGet('central_mirror_pending_v2'))")
 sent=len(calls);p.evaluate("async()=>await(await import('./js/central-mirror-runner.js')).checkCentralMirror()")
 assert calls[sent:]==[],calls[sent:]
 p.reload();p.wait_for_selector('#screen[data-view-ready="1"]');view=open_review()
 view.get_by_role('button',name='Bekleyen makbuzu kontrol et').click()
 view.get_by_role('status').get_by_text('Merkezi revizyon: 20',exact=False).wait_for()
 assert p.evaluate("async()=>{const d=await import('./js/db.js');return (await d.metaGet('central_mirror_cursor_v1')).revision===20&&(await d.metaGet('central_mirror_pending_v2'))===null;}")
 assert p.evaluate("async()=>JSON.stringify(await(await import('./js/db.js')).dumpAll())")==before
 assert not errors,errors;assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
 print('PASS integrated recovery162: actual menu, absent grant blocks, lost finish, pending lock, reload, exact receipt, unchanged records')
 b.close()
