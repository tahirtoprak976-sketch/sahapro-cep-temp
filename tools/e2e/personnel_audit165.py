"""Mobile payroll audit. Only synthetic, isolated, loopback data."""
import sys, uuid
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
url=sys.argv[1].rstrip('/')+'/'
assert urlparse(url).hostname in ('localhost','127.0.0.1')
key='?db=TEST_audit_'+uuid.uuid4().hex
with sync_playwright() as w:
 b=w.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 c=b.new_context(viewport={'width':360,'height':800},timezone_id='Europe/Istanbul')
 c.add_init_script("localStorage.setItem('sp_role','boss')")
 p=c.new_page()
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.set_default_timeout(7000)
 p.goto(url+'robots.txt'+key)
 who,bank,wage=p.evaluate("""async()=>{
  const D=await import('./js/db.js'), E=await import('./js/enterprise-db.js'),P=await import('./js/payroll-core.js')
  const ok=(b,t)=>{if(!b)throw Error(t)}
  const v=await D.saveNew('vehicles',{name:'TEST Araç'}),c=await D.saveNew('customers',{name:'TEST Müşteri'})
  const people=[]
  for(let n=0;n<10;n++)people.push(await D.saveNew('personnel',{name:'TEST '+n,...(n===9?{pay_type:'Yevmiye',daily_wage:1500,vehicle_id:v.id}:{salary:30000,pay_type:'Aylık'})}))
  await D.saveNew('work_records',{customer_id:c.id,vehicle_id:v.id,unit:'Saat',quantity:1,date:'2026-08-03',work_type:'TEST'})
  const bank=await E.saveBank({name:'TEST Banka',opening_date:'2026-01-01',opening_balance:200000})
  const date='2026-08-02',period='2026-08'
  const advance=i=>({personnel_id:people[i].id,date,period,kind:'Avans',amount:500,method:'Banka',bank_account_id:bank.id})
  const field=i=>D.saveNew('personnel_events',{personnel_id:people[i].id,date,event_type:'Avans',amount:500})
  const reject=async run=>{try{await run()}catch(e){return e.message}throw Error('İkinci hareket kabul edildi')}
  await E.savePayroll(advance(0))
  await reject(()=>field(0))
  await field(1)
  await reject(()=>E.savePayroll(advance(1)))
  const pair=await Promise.allSettled([field(2),E.savePayroll(advance(2))])
  ok(pair.filter(x=>x.status==='fulfilled').length===1,'race')
  await reject(()=>E.savePayroll({...advance(3),kind:'Ücret Ödemesi',method:'Nakit'}))
  const fresh=P.payrollFor(await D.dumpAll(),people[4],period)
  const today=(await import('./js/core.js')).todayStr()
  const settle=account=>E.settleMonth(people[4].id,period,fresh,{date:today,accrualDate:'2026-08-31',amount:30000,account})
  await reject(()=>settle('TEST_missing'))
  await E.savePayroll(advance(4))
  await reject(()=>settle(bank.id))
  const d=await D.dumpAll()
  ok(!d.payroll_entries.some(x=>x.kind!=='Avans')&&!d.cash_records.length,'partial payment')
  ok(d.payroll_entries.length===d.bank_movements.length,'orphan')
  ok(d.payroll_entries.length+d.personnel_events.length===4,'repeat')
  return [people[0].id,bank.id,people[9].id]
 }""")
 def go(route):
  p.goto(url+'index.html'+key+'#/'+route)
  p.wait_for_selector('#screen[data-view-ready="1"]')
 def accept():
  p.locator('.sheet [data-x="1"]').last.click()
 go('personel/hareket?pid='+who)
 p.fill('[data-form] [name=date]','2026-08-02')
 p.fill('[data-form] [name=amount]','500')
 p.fill('[data-form] [name=description]','TEST AVANS')
 p.click('[data-save]')
 p.wait_for_selector('[data-e-form]')
 assert p.input_value('[name=kind]')=='Avans' and p.input_value('[name=amount]')=='500'
 assert p.input_value('[name=note]')=='TEST AVANS' and 'AVANS' not in p.url
 p.select_option('[name=method]','Banka')
 p.select_option('[name=bank_account_id]',bank)
 p.click('[data-e-save]')
 p.get_by_text('aynı gün aynı tutarlı',exact=False).first.wait_for()
 go('puantaj/'+wage+'?ay=2026-08')
 assert p.locator('[data-pay]').is_disabled()
 assert not p.locator('[data-pay-bank]').count()
 p.click('[data-day="2026-08-03"]')
 p.wait_for_selector('[data-pay-bank]')
 assert '1.500,00' in p.inner_text('#screen')
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
 go('puantaj/'+who+'?ay=2026-08')
 p.select_option('[data-pay-bank]',bank)
 p.click('[data-pay]');accept()
 assert p.input_value('[data-p]')=='29500'
 accept();p.get_by_text('Ödemeyi kaydet',exact=True).last.click()
 p.wait_for_function("""async()=> (await(await import('./js/db.js')).listActive('payroll_entries')).some(x=>x.kind==='Ücret Ödemesi')""")
 result=p.evaluate("""async pid=>{
   const d=await(await import('./js/db.js')).dumpAll(), E=await import('./js/enterprise-core.js'), P=await import('./js/payroll-core.js')
   return [E.payrollBalance(d.payroll_entries,pid),P.payrollFor(d,d.personnel.find(x=>x.id===pid),'2026-08').remaining,d.cash_records.length,d.payroll_entries.filter(x=>x.personnel_id===pid&&x.bank_movement_id).length]
 }""",who)
 assert result==[0,0,0,2],result
 assert not errors,errors
 print('PASS 165 same advance both orders + race, 29500 bank, stale and partial rejection, manual day, both balances zero')
 b.close()
