"""Unproven r09/r17 fields stay draft-only; scoped answers never authorize Save."""
import json, subprocess, sys, uuid
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
base=(sys.argv[1] if len(sys.argv)>1 else 'http://localhost:8841/').rstrip('/')+'/'
assert urlparse(base).hostname in ('localhost','127.0.0.1')
root=Path(__file__).resolve().parents[2]
fixture=json.loads(subprocess.check_output(['node','--input-type=module','-e',"import{source,fixture,fixtureSettings,message}from'./tests/assistant-gold/real-messages/fixture.mjs';console.log(JSON.stringify({d:fixture(),rules:fixtureSettings().assistant_rules,text:source.cases.filter(c=>['r09','r17'].includes(c.id)).map(message).join('\\n')}));"],cwd=root,text=True))
with sync_playwright() as w:
    browser=w.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    for scenario in ['shared_material','manual_material_preserved']:
        context=browser.new_context(viewport={'width':390,'height':844},service_workers='block')
        context.add_init_script("localStorage.setItem('sp_role','boss');localStorage.setItem('sp_assistant_details_v1','expanded')")
        page=context.new_page();page.clock.set_fixed_time(datetime(2026,11,4,12,tzinfo=timezone.utc))
        calls=[];errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        def mock(route):
            calls.append(route.request.post_data)
            route.fulfill(status=200,content_type='application/json',body=json.dumps({'candidates':[{'content':{'parts':[{'text':'{}'}]},'finishReason':'STOP'}]}))
        context.route('https://generativelanguage.googleapis.com/**',mock)
        url=base+'index.html?db=TEST_unknown166_'+uuid.uuid4().hex
        page.goto(url+'#/daha');page.wait_for_selector('#screen[data-view-ready="1"]')
        page.evaluate("""async f=>{const db=await import('./js/db.js');for(const[k,rows]of Object.entries(f.d))for(const row of rows)await db.put(k,row);for(const[k,v]of Object.entries({assistant_rules:f.rules,gemini_key:'TEST_FAKE',gemini_model:'TEST_MODEL',gemini_consent:true,gemini_daily_limit:20}))await db.metaSet(k,v)}""",fixture)
        snapshot="async()=>{const db=await import('./js/db.js');return {data:await db.dumpAll(),rules:await db.metaGet('assistant_rules')}}"
        before=page.evaluate(snapshot)
        page.goto(url+'#/akilli-asistan');page.wait_for_function("()=>document.querySelector('[data-ask]')?.disabled===false")
        page.fill('[data-msg]',fixture['text']);page.click('[data-ask]')
        page.wait_for_selector('[data-hybrid-coverage]');page.wait_for_function("()=>document.querySelector('[data-ask]')?.disabled===false")
        assert page.locator('[data-kind=work]').count()==5
        assert page.locator('[data-kind=fuel]').count()==1
        customer=page.locator('[data-kind=work][data-i="0"]')
        first=page.locator('[data-kind=work][data-i="3"]');second=page.locator('[data-kind=work][data-i="4"]')
        assert customer.locator('[name=customer]').input_value()==''
        assert not customer.locator('[data-pick]').is_checked()
        for card in [first,second]:
            assert card.locator('[name=material]').input_value()==''
            assert not card.locator('[data-pick]').is_checked()
        assert 'imrek mustafa' in page.locator('[data-review-questions]').inner_text().lower()
        def field_state():
            return page.locator('[data-kind]').evaluate_all("cards=>cards.map(c=>({kind:c.dataset.kind,index:c.dataset.i,fields:Object.fromEntries([...c.querySelectorAll('[name]')].map(e=>[e.name,e.type==='checkbox'?e.checked:e.value]))}))")
        for card in [first,second]:
            assert 'Bu seferin malzemesini doğrulayın?' in card.locator('[data-review-warning]').inner_text()
        if scenario=='manual_material_preserved':
            first.locator('[name=material]').fill('Moloz');first.locator('[name=material]').dispatch_event('change')
            second.locator('[name=description]').fill('TEST user description stays');second.locator('[name=description]').dispatch_event('change')
        protected=field_state()
        question=page.locator('[data-question]').filter(has_text='Hangi malzeme?')
        assert question.count()==1
        assert ('1 kart' if scenario=='manual_material_preserved' else '2 kart') in question.inner_text()
        question.locator('input').fill('Hafriyat');question.get_by_role('button',name='Uygula',exact=True).click()
        after=field_state()
        for card in [first,second]:
            assert 'Bu seferin malzemesini doğrulayın?' not in card.locator('[data-review-warning]').inner_text()
        targets={'4'} if scenario=='manual_material_preserved' else {'3','4'}
        for old,new in zip(protected,after):
            expected=json.loads(json.dumps(old))
            if old['kind']=='work' and old['index'] in targets:expected['fields']['material']='Hafriyat'
            assert new==expected,(old,new)
        assert customer.locator('[name=customer]').input_value()==''
        assert all(not c.locator('[data-pick]').is_checked() for c in [customer,first,second])
        # Selecting an existing customer is an explicit user answer to that card only.
        customer_question=page.locator('[data-question]').filter(has_text='imrek mustafa')
        assert customer_question.count()==1
        protected=field_state()
        customer_question.get_by_role('button',name='Lena',exact=True).click()
        after=field_state()
        for old,new in zip(protected,after):
            expected=json.loads(json.dumps(old))
            if old['kind']=='work' and old['index']=='0':expected['fields']['customer']='TEST_REAL_CUSTOMER_LENA'
            assert new==expected,(old,new)
        assert not customer.locator('[data-pick]').is_checked()
        if scenario=='manual_material_preserved':
            # Clearing a manual answer restores the required question; no silent fallback.
            first.locator('[name=material]').fill('   ');first.locator('[name=material]').dispatch_event('change')
            reopened=page.locator('[data-question]').filter(has_text='Hangi malzeme?')
            assert reopened.count()==1 and '1 kart' in reopened.inner_text()
            assert 'Bu seferin malzemesini doğrulayın?' in first.locator('[data-review-warning]').inner_text()
            assert 'Bu seferin malzemesini doğrulayın?' not in second.locator('[data-review-warning]').inner_text()
            assert second.locator('[name=material]').input_value()=='Hafriyat'
            assert not first.locator('[data-pick]').is_checked()
            assert first.locator('[data-field-confidence=material]').get_attribute('data-level')=='BILINMIYOR'
        assert page.evaluate(snapshot)==before
        assert len(calls)==1 and not errors,(len(calls),errors)
        for width in [320,360,390,768]:
            page.set_viewport_size({'width':width,'height':844})
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        print(json.dumps({'scenario':scenario,'businessWrites':0,'newCustomers':0,'persistedRules':0,'answerApiRequests':0,'realGemini':False,'cards':6,'pageErrors':errors}),flush=True)
        context.close()
    browser.close()
