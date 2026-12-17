// Disposable RPC adapter for the browser suite. No network or live credentials.
import {fixture,owner,driver,task,feed} from './fixture.mjs';
import {createInterface} from 'node:readline';
import {randomUUID as uuid} from 'node:crypto';
const {db,command}=await fixture(),session=uuid(),send=c=>command(driver,{request:uuid(),...c});
const {today:day}=await command(driver,feed);
const tomorrow=new Date(Date.parse(day)+86400000).toISOString().slice(0,10);
await send({op:'submit',task,rev:0,day,vehicle:'TEST_V1',quantity:5,unit:'Sefer',note:'TEST 5'});
await send({op:'submit',task:null,proposal:{customer:'TEST Yeni',site:'TEST Alan',activity:'Kazı'},rev:0,day,vehicle:'TEST_V1',quantity:3,unit:'Saat',note:''});
await send({op:'cash_submit',day,payer:'TEST Merkez',kurus:125025,received:true});
for(const [kind,details] of Object.entries({
 fuel:{vehicle:'TEST_V1',source:'station',ml:28300},expense:{kurus:9805},fault:{vehicle:'TEST_V1',urgent:true},
 advance:{kurus:50000},time:{start:'08:00',end:'17:00',rest:60},leave:{start:tomorrow,end:tomorrow,category:'unpaid'}
}))await send({op:'send_request',kind,details,day,note:'TEST '+kind});
await db.query('update solo_field.access set device_session=$1 where uid=$2',[session,owner]);
await db.query('insert into auth.sessions values($1,$2)',[session,owner]);
console.log(day);
for await(const line of createInterface({input:process.stdin})){
 const {fn,cmd,photo}=JSON.parse(line);
 try{
   if(fn==='work_cash'){
     await send({op:'submit',task:null,proposal:{customer:'TEST Merkez',site:'Kuzey Şantiyesi',activity:'Vinç Çalışması'},
       rev:0,day,vehicle:'TEST_V2',quantity:2,unit:'Adet',note:'TEST 179',
       cash:{payer:'TEST Merkez',kurus:250025,received:true,custody:'reported'}});
     console.log('ok');continue;
   }
   if(fn==='operations'){
     const w=await send({op:'submit',task,rev:0,day,vehicle:'TEST_V2',quantity:7,unit:'Sefer',note:'TEST signed'});
     for(const [qty,prior] of [[4,0],[3,4]])await send({op:'send_request',kind:'receipt',details:{slip:w.id,rev:w.revision,qty,prior,receiver:'TEST Şef'},day,note:'',photo:photo[prior?1:0]});
     for(const [payer,kurus] of [['own',125000],['card',125000],['credit',235000]])await send({
       op:'send_request',kind:'expense',details:{stage:'done',vehicle:'TEST_V1',shop:'TEST Lastik',action:'Lastik',condition:'Hazır',payer,kurus},day,note:'TEST '+payer});
     console.log('ok');continue;
   }
   if(photo){await send({op:'send_request',kind:'receipt',details:{},day,note:'TEST',photo});console.log('ok');continue;}
   if(!['bridge','command'].includes(fn))throw Error('test endpoint');
   const data=await db.transaction(async tx=>{
     await tx.exec('set local role authenticated');
     await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[owner,JSON.stringify({session_id:session})]);
     return (await tx.query('select public.solo_field_'+fn+'($1) data',[cmd])).rows[0].data;
   });
   console.log(JSON.stringify(data));
 }catch(e){console.log(JSON.stringify({message:e.message}));}
}
await db.close();
