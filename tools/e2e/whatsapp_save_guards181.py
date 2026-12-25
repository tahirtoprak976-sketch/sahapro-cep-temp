"""Verify WhatsApp save guards against a loopback TEST database."""
from datetime import datetime, timezone
import sys
from urllib.parse import urlsplit
from uuid import uuid4

from playwright.sync_api import sync_playwright


base = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8856/').rstrip('/') + '/'
assert urlsplit(base).hostname in ('127.0.0.1', 'localhost')
fuel_line = '30 litre mazot aldım'
fuel_message = f'[12/12/2026 17:30] TEST Sürücü: {fuel_line}'
work_message = '[13/12/2026 17:31] TEST Sürücü: TEST Akasya 2 sefer hafriyat şantiye'
incomplete_message = '[12/12/2026 17:30] TEST Sürücü: TEST Akasya 1 sefer şantiye'


def setup(browser):
    context = browser.new_context(service_workers='block')
    context.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
    context.add_init_script("localStorage.setItem('sp_role','boss')")
    page = context.new_page()
    page.clock.set_fixed_time(datetime(2026, 12, 14, 12, tzinfo=timezone.utc))
    app = base + 'index.html?db=TEST_REVIEW_' + uuid4().hex[:12]
    page.goto(app.replace('index.html', 'README.md'))
    page.evaluate("""async()=>{const db=await import('./js/db.js');
        await db.put('personnel',{id:'TEST_DRIVER',name:'TEST Sürücü',vehicle_id:'TEST_TRUCK'});
        await db.put('vehicles',{id:'TEST_TRUCK',name:'TEST Tır',type:'Tır',plate:'99TEST168',assignee_id:'TEST_DRIVER'});
        await db.put('customers',{id:'TEST_CUSTOMER',name:'TEST Akasya İnşaat'});
        await db.put('sites',{id:'TEST_SITE',name:'TEST Akasya',customer_id:'TEST_CUSTOMER'});
    }""")
    return context, page, app


def read_message(page, app, message):
    page.goto(app + '#/daha')
    page.locator('#screen[data-view-ready="1"]').wait_for()
    page.goto(app + '#/akilli-asistan')
    page.locator('textarea[data-msg]').fill(message)
    page.locator('[data-ask]').click()
    page.locator('[data-hybrid-coverage]').wait_for()


def expand(card):
    details = card.locator('[data-record-details]')
    if details.get_attribute('open') is None:
        details.locator('summary').click()


def select_only(page, card):
    page.locator('[data-kind] [data-pick]:checked').evaluate_all(
        'inputs => inputs.forEach(input => input.click())'
    )
    card.locator('[data-pick]').check()


def records(page, store):
    return page.evaluate("async store=>(await import('./js/db.js')).listActive(store)", store)


def fuel_card(page, app):
    read_message(page, app, fuel_message + '\n' + work_message)
    card = page.locator('[data-kind=fuel]')
    expand(card)
    assert card.locator('[name=liters]').input_value() == '30'
    card.locator('[name=source]').select_option('Akaryakıt İstasyonu')
    select_only(page, card)


def expect_duplicate(page, name='Vazgeç'):
    page.locator('[data-save]').click()
    prompt = page.locator('.sheet').filter(has_text='Bu satır zaten kaydedildi')
    prompt.get_by_role('button', name=name, exact=True).click()
    page.locator('[data-save]').wait_for(state='detached')


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox"])
    context, page, app = setup(browser)
    fuel_card(page, app)
    assert not records(page, 'fuel_records')
    page.locator('[data-save]').click()
    page.locator('[data-saved-record]').wait_for()
    assert len(records(page, 'fuel_records')) == 1

    page.reload()
    fuel_card(page, app)
    expect_duplicate(page)
    assert len(records(page, 'fuel_records')) == 1
    fuel_card(page, app)
    expect_duplicate(page, 'Ayrı kayıt olarak kaydet')
    assert len(records(page, 'fuel_records')) == 2
    context.close()
    print('PASS hybrid fuel replay after reload requires separate confirmation', flush=True)

    context, page, app = setup(browser)
    # Model a record created by the former task-UUID operation key.
    page.evaluate("""async ({message, fragment})=>{const db=await import('./js/db.js');
        await db.saveNew('fuel_records',{date:'2026-12-12',vehicle_id:'TEST_TRUCK',liters:30,
          total:null,fuel_source:'Akaryakıt İstasyonu',
          assistant_origin:{version:1,kind:'fuel',message,fragment,status:'matched',fields:{}}},
          'TEST prior format',{op:{id:'agent:TEST_OLD_TASK',hash:'TEST_OLD_HASH'}});
    }""", {'message': fuel_message + '\n' + work_message, 'fragment': fuel_line})
    fuel_card(page, app)
    expect_duplicate(page)
    assert len(records(page, 'fuel_records')) == 1
    print('PASS legacy exact source replay requires confirmation', flush=True)

    original = records(page, 'fuel_records')
    for field, value in [('liters', '31'), ('total', '1500')]:
        fuel_card(page, app)
        control = page.locator(f'[data-kind=fuel] [name={field}]')
        control.fill(value)
        assert control.input_value() == value
        page.locator('[data-save]').click()
        page.locator('[data-save]').wait_for(state='detached')
        assert records(page, 'fuel_records') == original, f'Changed {field} wrote a second fuel record'
        page.locator('[data-out]').get_by_text('Kaydedildi: 1 satır daha önce farklı bilgilerle kaydedildiği için atlandı.', exact=True).wait_for()
        assert not page.locator('[data-saved-record]').count()
        print(f'PASS legacy source replay with changed {field} is blocked', flush=True)
    context.close()

    context, page, app = setup(browser)
    read_message(page, app, incomplete_message + '\n' + work_message)
    cards = page.locator('[data-kind=work]')
    assert cards.count() == 2
    first = cards.nth(0)
    assert first.locator('[name=material]').input_value() == ''
    select_only(page, first)
    cards.nth(1).locator('[data-pick]').check()
    page.locator('[data-save]').click()
    page.get_by_text('Bu seferin malzemesini doğrulayın. Hiçbir kart kaydedilmedi.', exact=True).wait_for()
    assert not records(page, 'work_records')
    expand(first)
    first.locator('[name=material]').fill('hafriyat')
    page.locator('[data-save]').click()
    page.locator('[data-saved-record]').nth(1).wait_for()
    saved = records(page, 'work_records')
    assert len(saved) == 2 and all(row['material'] == 'hafriyat' for row in saved)
    context.close()
    browser.close()
    print('PASS missing material blocks the full batch until explicit confirmation', flush=True)
