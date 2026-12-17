import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture,owner,driver,other,stranger,feed} from './fixture.mjs';

test('Customer picker • explicit sharing, 90 customers, role, change and replay',async t=>{
  const {db,as,command}=await fixture();
  t.after(()=>db.close());
  const share=(uid,ids,visible=true)=>command(uid,{op:'customer_visibility',ids,visible});
  const site=visible=>command(owner,{op:'site_visibility',ids:['TEST_SITE_1'],visible});
  await db.exec(`insert into solo_field.party_ref
    select 'TEMP_'||i,'TEST Firma '||i,'TEST Firma '||i from generate_series(3,90) i`);
  const ids=(await command(owner,feed)).directory.customers.map(x=>x.id);
  const {today:day,customerChoices}=await command(driver,feed);
  assert.equal(ids.length,90);
  assert.deepEqual(customerChoices,[]);
  await assert.rejects(share(stranger,ids),/FIELD_ACCESS/);
  await assert.rejects(share(driver,ids),/FIELD_ROLE/);
  await assert.rejects(share(owner,['C1','bad']),/FIELD_SCOPE/);
  await assert.rejects(share(owner,['C1','C1']),/FIELD_SCOPE/);
  await assert.rejects(share(owner,['C1'],'false'),/FIELD_INVALID/);
  await assert.rejects(share(owner,[]),/FIELD_INVALID/);
  await assert.rejects(as(driver,'select * from solo_field.party_ref'),/permission denied/);
  assert.deepEqual((await command(owner,feed)).visibleCustomerIds,[]);
  await share(owner,ids);
  await share(owner,ids);
  const snapshot=await command(other,feed);
  assert.equal(snapshot.directory,null);
  assert.equal(snapshot.visibleCustomerIds,undefined);
  assert.equal(snapshot.customerChoices.length,90);
  assert.ok(snapshot.customerChoices.every(c=>Object.keys(c).sort().join(',')==='label,name'));
  assert.deepEqual(snapshot.siteChoices,[]);
  assert.equal((await db.query("select * from solo_field.control_log where operation='customer_open'")).rows.length,90);
  const sample={op:'submit',day,task:null,rev:0,request:crypto.randomUUID(),vehicle:'TEST_V1',
    quantity:1,unit:'Saat',note:'',siteMode:'location',proposal:{customer:'TEST Merkez',site:'TEST Konum',activity:'TEST Kazı'}};
  const send=(mode,customer,site='TEST Konum')=>command(driver,{...sample,siteMode:mode,request:crypto.randomUUID(),
    proposal:{...sample.proposal,customer,site}});
  await assert.rejects(send('location','TEST Yanlış'),/FIELD_SITE_CHANGED/);
  await assert.rejects(send('new_customer',' TEST  Merkez '),/FIELD_SITE_CHANGED/);
  await assert.rejects(send('new_customer','TEST Taşeron'),/FIELD_SITE_CHANGED/);
  await assert.rejects(send('location','TEST Merkez',' '),/FIELD_PROPOSAL/);
  await assert.rejects(send('location','TEST Merkez','x'.repeat(91)),/FIELD_PROPOSAL/);
  const saved=await command(driver,sample);
  assert.equal(saved.state,'pending');
  await site(true);
  assert.deepEqual(await command(driver,sample),saved);
  await assert.rejects(send('location','TEST Merkez','Başka Yer'),/FIELD_SITE_CHANGED/);
  const projected=await command(driver,feed);
  assert.equal(projected.siteChoices.length,1);
  assert.equal(projected.customerChoices.length,89);
  assert.equal(projected.reports.length,1);
  await site(false);
  await share(owner,['C1'],false);
  assert.deepEqual(await command(driver,sample),saved);
  await assert.rejects(send('location','TEST Merkez','Başka Yer'),/FIELD_SITE_CHANGED/);
  assert.equal((await send('new_customer','TEST Yepyeni')).state,'pending');
  assert.equal((await command(other,feed)).reports.length,0);
  assert.equal((await command(owner,feed)).directory.customers.length,90);
});
