import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture,owner,driver,other,feed} from './fixture.mjs';
test('Private field requests validate source, receipt, money, time, review and replay',async t=>{
 const {db,as,command}=await fixture();t.after(()=>db.close());
 const {today:day}=await command(driver,feed);
 const request=(kind,details,extra={})=>({op:'send_request',request:crypto.randomUUID(),kind,day,details,note:'TEST',...extra});
 const send=c=>command(driver,c);
 const fuel={vehicle:'TEST_V2',source:'depot',ml:150500};
 const time={start:'08:00',end:'17:00',rest:60};
 const leave={start:day,end:day,category:'annual'};
 for(const c of [request('expense',{kurus:-3}),request('advance',{kurus:0.5}),request('expense',{kurus:550},{note:''}),
   request('advance',{kurus:55},{delivered:true}),request('time',{...time,rest:550}),request('time',{...time,end:'06:00'}),
   request('fault',{vehicle:'X',urgent:true}),request('fuel',{...fuel,source:'buyer'}),request('fuel',{...fuel,ml:0}),
   request('leave',{...leave,end:'2000-01-01'}),request('receipt',{}),request('receipt',{},{photo:'aGVsbG8='})])
   await assert.rejects(send(c),/FIELD_/);
 const sample=Buffer.concat([Buffer.from('ffd8ff','hex'),Buffer.alloc(110),Buffer.from('ffd9','hex')]).toString('base64');
 const receipt=request('receipt',{},{photo:sample});
 await assert.rejects(command(owner,receipt),/FIELD_/);
 for(const c of [request('fuel',fuel),request('fault',{vehicle:'TEST_V1',urgent:true}),request('expense',{kurus:6060}),
   request('advance',{kurus:7810}),request('leave',leave),request('time',time),receipt]){
   assert.equal((await send(c)).state,'pending');
   assert.equal((await send(c)).state,'pending');
   await assert.rejects(send({...c,request:crypto.randomUUID()}),/CONFLICT/);
 }
 const media={op:'evidence',request:receipt.request};
 await assert.rejects(as(driver,'select * from solo_field.evidence'),/denied/);
 await assert.rejects(command(other,media),/SCOPE/);
 assert.equal((await command(owner,media)).jpeg,sample);
 const review={op:'review_request',state:'accepted',request:receipt.request,note:'',reviewed:true};
 await assert.rejects(send(review),/FIELD_/);
 await assert.rejects(command(owner,{...review,reviewed:false}),/FIELD_/);
 assert.equal((await command(owner,review)).state,'accepted');
 await assert.rejects(command(owner,review),/CLOSED/);
 assert.equal((await command(other,feed)).requests.length,0);
 const data=await send(feed);
 assert.equal(data.requests.length,7);
 assert(!JSON.stringify(data).includes(sample));
 assert.equal(data.reports.length+data.cash.length,0);
});
