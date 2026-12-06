"""Real IndexedDB candidate journal proof; synthetic database, localhost only."""
import argparse,uuid
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
ap=argparse.ArgumentParser();ap.add_argument('url');a=ap.parse_args();base=a.url.rstrip('/')+'/'
assert urlsplit(base).hostname in ('localhost','127.0.0.1')
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 c=b.new_context(viewport={'width':360,'height':820})
 c.route('**/*',lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(base).netloc else r.abort())
 p=c.new_page()
 # Static document establishes the origin and DB query without running the production app.
 url=base+'infrastructure/solo-mcp/README.md?db=TEST_recovery_'+uuid.uuid4().hex[:10]
 p.goto(url)
 fixture=p.evaluate("""async()=>{
  const db=await import('/js/db.js'),{KEYS,createRecoveryJournal}=await import('/infrastructure/solo-mcp/recovery-journal.mjs');
  const channel=crypto.randomUUID(),device_id='TEST_device',cursor={channel,revision:18,source_sha256:'a'.repeat(64)};
  const pending={channel,device_id,base_revision:19,base_hash:'b'.repeat(64),source_hash:'c'.repeat(64),record_count:2,file_count:0,run_id:crypto.randomUUID(),captured_at:'2026-01-01T00:00:00Z',recovery:{grant_id:crypto.randomUUID(),cursor_revision:18,cursor_hash:cursor.source_sha256,reviewed_diff_hash:'d'.repeat(64)}};
  const head={enabled:true,revision:20,source_sha256:pending.source_hash,record_count:2,file_count:0};
  const receipt={...head,head,run_id:pending.run_id,recovery:{...pending.recovery,head_revision:19,head_hash:pending.base_hash,phone_hash:pending.source_hash}};
  await db.metaSet(KEYS.device,device_id);await db.metaSet(KEYS.consent,{channel,enabled:true});await db.metaSet(KEYS.cursor,cursor);
  await db.saveNew('customers',{name:'TEST preserved'},'TEST');
  const before=JSON.stringify(await db.dumpAll());
  const journal=createRecoveryJournal({metaTxn:db.metaTxn,isReady:()=>true});await journal.stage(pending);
  return {pending,receipt,before};
 }""")
 p.reload()
 result=p.evaluate("""async f=>{
  const db=await import('/js/db.js'),{KEYS,createRecoveryJournal}=await import('/infrastructure/solo-mcp/recovery-journal.mjs');
  let ready=true;const journal=createRecoveryJournal({metaTxn:db.metaTxn,isReady:()=>ready});
  const initial=await journal.read();if(initial.cursor.revision!==18||initial.pending.run_id!==f.pending.run_id)throw Error('journal not durable');
  async function rejected(fn,code){try{await fn();}catch(e){if(String(e.message).includes(code))return;throw e;}throw Error('expected refusal '+code);}
  await rejected(()=>journal.finalize({pending:f.pending,receipt:{...f.receipt,run_id:'wrong'}}),'UNVERIFIED');
  ready=false;await rejected(()=>journal.finalize({pending:f.pending,receipt:f.receipt}),'JOURNAL_HELD');ready=true;
  await db.metaSet(KEYS.consent,{enabled:false,channel:f.pending.channel});await rejected(()=>journal.finalize({pending:f.pending,receipt:f.receipt}),'JOURNAL_HELD');
  await db.metaSet(KEYS.consent,{enabled:true,channel:f.pending.channel});
  const held=await journal.read();if(held.cursor.revision!==18||held.pending.run_id!==f.pending.run_id)throw Error('bad rollback');
  await journal.finalize({pending:f.pending,receipt:f.receipt});
  const final=await journal.read();if(final.cursor.revision!==20||final.pending!==null||final.status.state!=='verified')throw Error('commit missing');
  if(JSON.stringify(await db.dumpAll())!==f.before)throw Error('business data changed');
  return final.cursor.revision;
 }""",fixture)
 assert result==20
 p.reload()
 assert p.evaluate("""async()=>{const d=await import('/js/db.js');return (await d.metaGet('central_mirror_cursor_v1')).revision===20&&(await d.metaGet('central_mirror_pending_v2'))===null;}""")
 print('TEST recovery journal PASS: native IndexedDB reload, abort, consent, exact receipt, atomic cursor and pending, unchanged business stores')
 b.close()
