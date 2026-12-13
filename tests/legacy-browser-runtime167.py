"""Configured browser selection cannot silently depend on Playwright's cache."""
import importlib.util,os,sys,unittest
from pathlib import Path
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('browser_runtime',Path(__file__).resolve().parents[1]/'tools/e2e/support/browser_runtime.py')
runtime=importlib.util.module_from_spec(spec);spec.loader.exec_module(runtime)
class FakeBrowser:
    def __init__(self):self.chromium=self;self.calls=[]
    def launch(self,**options):self.calls.append(options);return options
class RuntimeContract(unittest.TestCase):
    def test_configured_binary_without_default_cache(self):
        fake=FakeBrowser()
        with patch.dict(os.environ,{'CHROMIUM_PATH':sys.executable,'PLAYWRIGHT_BROWSERS_PATH':'/TEST/no/browser/cache'}):
            result=runtime.launch_chromium(fake)
        self.assertEqual(result['executable_path'],sys.executable);self.assertEqual(len(fake.calls),1)
    def test_missing_configured_binary_is_fatal(self):
        fake=FakeBrowser()
        with patch.dict(os.environ,{'CHROMIUM_PATH':'/TEST/missing/browser'}):
            with self.assertRaisesRegex(RuntimeError,'CHROMIUM_PATH'):runtime.launch_chromium(fake)
        self.assertEqual(fake.calls,[])
    def test_media_options_preserved(self):
        fake=FakeBrowser();args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']
        result=runtime.launch_chromium(fake,executable_path=sys.executable,args=args,headless=True)
        self.assertEqual(result['args'],args+['--no-sandbox']);self.assertEqual(len(args),2);self.assertTrue(result['headless'])
    def test_no_sandbox_flag_not_duplicated(self):
        result=runtime.launch_chromium(FakeBrowser(),executable_path=sys.executable,args=['--no-sandbox'])
        self.assertEqual(result['args'],['--no-sandbox'])
if __name__=='__main__':unittest.main()
