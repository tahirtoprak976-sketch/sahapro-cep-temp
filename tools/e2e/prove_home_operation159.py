"""Show the existing closing-link defect on untouched v3.10.56; never use owner data."""
import io,subprocess,sys,tarfile,tempfile,threading
from pathlib import Path,PurePosixPath
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
root=Path(__file__).resolve().parents[2]
with tempfile.TemporaryDirectory(prefix='TEST-assistant159-old-home-') as tmp:
 old=Path(tmp)
 with tarfile.open(fileobj=io.BytesIO(subprocess.check_output(['git','archive','38b6048a9b3527544206195b4d7f5a41563233fe','--','.',':!data/transfers/**',':!data/remote-inbox/**',':!tests/assistant-gold/real-messages/**',':!qa-v311-phone/**'],cwd=root))) as archive:
  for item in archive.getmembers():
   p=PurePosixPath(item.name)
   if p.is_absolute() or '..' in p.parts:raise ValueError('Unsafe archive')
   if item.name.startswith(('data/transfers/','data/remote-inbox/')):continue
   target=old.joinpath(*p.parts)
   if item.isdir():target.mkdir(parents=True,exist_ok=True)
   elif item.isfile():target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(archive.extractfile(item).read())
   else:raise ValueError('Unexpected archive link')
 class Handler(SimpleHTTPRequestHandler):
  def __init__(self,*a,**k):super().__init__(*a,directory=str(old),**k)
  def log_message(self,*a):pass
 server=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=server.serve_forever,daemon=True).start()
 try:
  r=subprocess.run([sys.executable,str(root/'tools/e2e/daily_review126.py'),f'http://127.0.0.1:{server.server_port}/'],capture_output=True,text=True)
  Path('/tmp/assistant159-baseline-closing.log').write_text(r.stdout+r.stderr)
  assert r.returncode and 'data-op-pane=close' in r.stderr and 'TimeoutError' in r.stderr,'The original closing-link defect was not reproduced'
  print('v3.10.56 closing-link failure reproduced using unchanged daily_review126 expectations; only synthetic TEST browser records')
 finally:server.shutdown()
