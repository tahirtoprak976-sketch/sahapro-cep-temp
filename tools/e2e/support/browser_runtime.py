"""Explicit installed Chromium and PIN-aware readiness for isolated loopback TESTs."""
import os
import shutil
from pathlib import Path
from urllib.parse import urlparse,urlencode


def launch_chromium(playwright, **options):
    executable=options.pop('executable_path',None) or os.environ.get('CHROMIUM_PATH') or shutil.which('chromium')
    if not executable or not Path(executable).is_file() or not os.access(executable,os.X_OK):
        raise RuntimeError('TEST Chromium executable unavailable; set CHROMIUM_PATH to the installed browser')
    args=list(options.pop('args',[]))
    if '--no-sandbox' not in args:args.append('--no-sandbox')
    return playwright.chromium.launch(executable_path=executable,args=args,**options)


def open_assistant(page, base, pin, *, database=None):
    """One navigation; await real composer or the real PIN gate, never reload/retry."""
    if urlparse(base).hostname not in ('localhost','127.0.0.1'):
        raise ValueError('Loopback TEST application only')
    if database is not None and not database.startswith('TEST_'):
        raise ValueError('Only an explicit TEST database is allowed')
    query='?'+urlencode({'db':database}) if database else ''
    page.goto(base.rstrip('/')+'/index.html'+query+'#/akilli-asistan')
    page.wait_for_function("""()=>{
      const pin=document.querySelector('#lock-root [data-pw]');
      const composer=document.querySelector('#screen[data-view-ready="1"] textarea[data-msg]');
      return !!pin || !!composer;
    }""")
    lock=page.locator('#lock-root [data-pw]')
    if lock.count():
        lock.fill(pin)
        page.locator('#lock-root [data-go-un]').click()
        page.locator('#lock-root').wait_for(state='detached')
    page.locator('#screen[data-view-ready="1"] textarea[data-msg]').wait_for(state='visible')
    page.wait_for_function("()=>document.querySelector('#screen [data-ask]')?.disabled===false")
