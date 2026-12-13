"""Build an offline rollback rehearsal. No deployment or user DB access."""
import argparse
from pathlib import Path
import subprocess
parser=argparse.ArgumentParser()
parser.add_argument('output',type=Path)
args=parser.parse_args()
base='c94e541c69402b453f942c103852cbc38d8bfa32'
root=Path(__file__).resolve().parents[1]
out=args.output.resolve()
if out==root or root in out.parents:
    raise ValueError('Use a new directory outside the checkout')
out.mkdir(exist_ok=False)
def read(ref,path):
    return subprocess.check_output(['git','show',ref+':'+path],cwd=root)
# Keep the read/write, payroll, privacy and restore code that understands
# records already made after upgrade. Roll back only the new dashboard.
paths=subprocess.check_output(['git','ls-files','-z','js','icons','index.html','sofor.html','styles.css','manifest.webmanifest','sw.js','data','vendor','kilavuz','fonts','assets'],cwd=root).decode().split('\0')
for name in filter(None,paths):
    dest=out/name
    dest.parent.mkdir(parents=True,exist_ok=True)
    if name=='js/personnel-workspace.js':
        dest.write_bytes(read(base,name))
    else:
        dest.write_bytes((root/name).read_bytes())
ops=out/'js/m-ops.js'
s=ops.read_text()
idx=s.index('mountSummary(panel')
a=s.rindex("  if(localStorage.getItem('sp_role')==='boss'){",0,idx)
b=s.index('\n  }',idx)+4
ops.write_text(s[:a]+s[b:])
worker=out/'sw.js'
s=worker.read_text()
assert '20261213-personnel165' in s
worker.write_text(s.replace('20261213-personnel165','20261213-personnel165-recovery'))
print('TEST only · prior personnel view, compatible storage and guards retained')
