"""Explicit minimal TEST catalog for legacy tests that used removed demo auto-seeding.
Never import an owner backup, and never run against a remote server.
"""
from urllib.parse import urlparse

def install_catalog(page, base):
    assert urlparse(base).hostname in ('127.0.0.1','localhost','::1'), 'Local TEST catalog only'
    base=base.split('index.html')[0]
    page.goto(base.rstrip('/')+'/README.md')
    page.evaluate('''async()=>{const db=await import('./js/db.js');
      if((await db.listActive('vehicles')).length||(await db.listActive('personnel')).length)throw Error('TEST catalog requires an empty isolated browser database');
      for(const [i,type]of ['Kamyonet','JCB','Manitou'].entries()){
       const pid='TEST_LEGACY_PERSON_'+i,vid='TEST_LEGACY_VEHICLE_'+i;
       await db.saveNew('personnel',{id:pid,name:'TEST Operatör '+i},'TEST');
       await db.saveNew('vehicles',{id:vid,name:'TEST '+type,plate:'99TEST'+(100+i),type,assignee_id:pid},'TEST');
       const person=await db.get('personnel',pid);await db.saveExisting('personnel',person,{vehicle_id:vid},'TEST');
      }
    }''')
