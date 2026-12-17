import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture,driver,other,owner,task,feed} from './fixture.mjs';
import {units,parseKurus} from '../src/work-cash.js';
const id=()=>crypto.randomUUID();
test('Job + cash are atomic, private and replay-safe through correction and transfer',async t=>{
 const {db,command,as}=await fixture();t.after(()=>db.close());
 const send=cmd=>command(driver,cmd);
 const {today:day}=await send(feed);
 const cash={payer:'TEST Merkez',kurus:250025,received:true,custody:'reported'};
 const cmd={op:'submit',request:id(),task,rev:0,vehicle:'TEST_V1',quantity:2,unit:'Adet',day,note:'',cash};
 await assert.rejects(as(driver,"select solo_field.gateway177('{}')"),/denied/);
 for(const change of [{received:false},{custody:'safe'},{custody:null},{kurus:0},{kurus:1.2},{kurus:100000000000},{report_id:id()}])
  await assert.rejects(send({...cmd,cash:{...cash,...change}}),/FIELD_CASH/);
 assert.equal((await send(feed)).reports.length,0);
 await assert.rejects(command(other,cmd),/SCOPE/);
 const w=await send(cmd);
 assert.deepEqual(await send(cmd),w);
 await assert.rejects(send({...cmd,cash:{...cash,custody:'worker'}}),/CONFLICT/);
 await assert.rejects(send({...cmd,cash:{...cash,kurus:201}}),/CONFLICT/);
 const second={...cmd,request:id(),vehicle:'TEST_V2',unit:'m³',quantity:1.15};
 await assert.rejects(send(second),/DUPLICATE_CASH/);
 assert.equal((await send(feed)).reports.length,1);
 const bills=(await command(owner,feed)).cash;
 assert.equal(bills.length,1);assert.equal(bills[0].report_id,w.id);assert.equal(bills[0].id,w.cash_id);
 assert.equal(bills[0].custody,'reported');assert.equal((await command(other,feed)).cash.length,0);
 const photo=Buffer.concat([Buffer.from('ffd8ff','hex'),Buffer.alloc(110),Buffer.from('ffd9','hex')]).toString('base64');
 await assert.rejects(send({op:'send_request',request:id(),kind:'receipt',day,note:'',photo,
  details:{slip:w.id,qty:0.5,prior:0,rev:1,receiver:'TEST'}}),/CLOSED/);
 await command(owner,{op:'correct',request:id(),day,task,rev:1,report:w.id,note:'TEST'});
 const fix={...cmd,report:w.id,rev:2,quantity:3,request:id()};
 await assert.rejects(send(fix),/CASH/);
 delete fix.cash;
 const revised=await send(fix);
 assert.equal((await send(feed)).cash.length,1);
 await command(owner,{op:'cash_accept',request:id(),id:w.cash_id,reviewed:true,feedback:''});
 assert.equal((await send(feed)).reports[0].state,'pending');
 await command(owner,{op:'accepted',request:id(),day,task,rev:revised.revision,report:w.id,note:''});
 const session=id();
 await db.query('update solo_field.access set device_session=$1 where uid=$2',[session,owner]);
 await db.query('insert into auth.sessions values($1,$2)',[session,owner]);
 const act=c=>db.transaction(async tx=>{
  await tx.exec('set local role authenticated');
  await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[owner,JSON.stringify({session_id:session})]);
  return (await tx.query('select public.solo_field_bridge($1) data',[c])).rows[0].data;
 });
 const reserve={op:'reserve',kind:'cash',source:w.cash_id,token:'a'.repeat(64)};
 await assert.rejects(act({...reserve,report:w.id}),/WORK_REQUIRED/);
 const work={...reserve,kind:'work',source:w.id};
 await act(work);await act({...work,op:'finish'});
 await assert.rejects(act(reserve),/WORK_REQUIRED/);
 await assert.rejects(act({...reserve,report:id()}),/WORK_REQUIRED/);
 assert.deepEqual(await act({...reserve,report:w.id}),{done:false});
 assert.deepEqual(await act({...reserve,op:'finish'}),{done:true});
});
test('All units with and without cash, decimals and invalid inputs',async t=>{
 const {db,command}=await fixture();t.after(()=>db.close());
 const {today:day}=await command(driver,feed);
 assert.equal(parseKurus('2500,09'),250009);
 for(const amount of ['0','2.500','-5','1e4','1,234',''])assert.equal(parseKurus(amount),0);
 const send=(unit,quantity,extra={})=>command(driver,{op:'submit',task:null,request:id(),day,rev:0,vehicle:'TEST_V1',note:'',
   proposal:{customer:'TEST',site:'TEST',activity:'TEST '+unit},unit,quantity,...extra});
 for(const unit of ['Adet','m³']){
  await command(owner,{op:'assign',id:'TEST_PERSON_A',site:'TEST_SITE_1',label:'TEST '+unit,day,unit});
  assert.ok((await command(driver,feed)).tasks.some(t=>t.unit===unit));
 }
 await assert.rejects(send('Sefer',2,{cash:{payer:'TEST Başka',received:true,custody:'worker',kurus:50}}),/CASH/);
 for(const [unit,q] of [['Sefer',1.5],['Adet',0.1],['Saat',25],['Yevmiye',2],['Ton',0.0011],['m³',-1]])await assert.rejects(send(unit,q),/QUANTITY/);
 for(const unit of units)await send(unit,unit==='m³'?1.125:1,unit==='Sefer'?{cash:{payer:'TEST',received:true,custody:'worker',kurus:12500}}:{});
 const {reports,cash}=await command(driver,feed);
 assert.equal(reports.length,6);assert.equal(cash.length,1);assert.equal(cash[0].custody,'worker');
});
