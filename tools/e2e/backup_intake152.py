"""Synthetic raw-file upload, resume and cached-root-worker compatibility at360px."""
import argparse,base64,hashlib,json,uuid
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
ap=argparse.ArgumentParser();ap.add_argument('url');ap.add_argument('--artifacts',default='/tmp/intake152-browser');args=ap.parse_args();base=args.url.rstrip('/')+'/';assert urlsplit(base).hostname in ('127.0.0.1','localhost');out=Path(args.artifacts);out.mkdir(parents=True,exist_ok=True)
data=bytes(i%251 for i in range(262161));digest=hashlib.sha256(data).hexdigest();id=str(uuid.uuid4());known={0};attempts=0
with sync_playwright()as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);c=browser.new_context(viewport={'width':360,'height':820});p=c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 def route(r):
  global attempts
  if urlsplit(r.request.url).netloc==urlsplit(base).netloc:r.continue_();return
  if not r.request.url.endswith('/solo-backup-intake'):r.abort();return
  headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type'}
  if r.request.method=='OPTIONS':r.fulfill(status=204,headers=headers);return
  b=r.request.post_data_json;a=b['action'];d=b['data'];result={'id':id,'state':'uploading','max_bytes':33554432,'parts':list(known)}
  if a=='begin':assert d['bytes']==len(data)and d['sha256']==digest
  if a=='part':
   attempts+=1
   if attempts==1:r.abort();return
   assert d['part']==1;raw=base64.b64decode(d['base64']);assert raw==data[262144:]and hashlib.sha256(raw).hexdigest()==d['sha256'];known.add(1)
  if a=='finish':assert known=={0,1};result.update(state='complete',bytes=len(data),sha256=digest,name='TEST-backup152.sahapro')
  r.fulfill(status=200,headers=headers,content_type='application/json',body=json.dumps({'ok':True,'result':result}))
 c.route('**/*',route);p.goto(base+'central-transfer/#id='+id+'&key='+'A'*43);p.wait_for_selector("#backup:not([disabled])")
 p.evaluate("async()=>{await navigator.serviceWorker.register('../sw.js');await navigator.serviceWorker.ready;}");p.reload();p.wait_for_selector("h1:text-is(\"Yedeğini aktar\")");assert p.evaluate("()=>!!navigator.serviceWorker.controller");p.wait_for_selector("#backup:not([disabled])")
 p.locator('#backup').set_input_files({'name':'TEST-backup152.sahapro','mimeType':'application/octet-stream','buffer':data});p.locator('#send').click();p.wait_for_selector("#status:has-text(\"Yedek sunucuya ulaştı\")");assert attempts==2;assert p.locator('#upload-form').is_hidden();assert p.locator('#progress').evaluate('(el)=>el.value')==100;assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1');assert not errors,errors;p.screenshot(path=str(out/'complete360.png'),full_page=True);(out/'result.json').write_text(json.dumps({'resume':True,'retry':True,'exact_file_sha':digest,'existing_sw_compatible':True,'mobile_width':360,'errors':errors},indent=2));browser.close();print('backup intake152 browser PASS: same file/last-part resume and network retry; exact receipt; cached root service worker;360px')
