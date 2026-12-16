// Disposable loopback stand-ins for Auth, PostgREST and Realtime. RPC runs the real pilot SQL.
import {createServer} from 'node:http';
import {WebSocketServer} from 'ws';
import {fixture,owner,driver,other,stranger} from './fixture.mjs';
import {readFile} from 'node:fs/promises';
const {db,command}=await fixture();
const accounts={manager:owner,driver,operator:other,uninvited:stranger};
const sessions=new Map();
const until=()=>Math.floor(Date.now()/1000)+3000;
const encode=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
const root=new URL('../dist/test/',import.meta.url);
const server=createServer(async(req,res)=>{
  const respond=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  try{
    if(req.method==='GET'){
      const name=path==='/'?'index.html':path.slice(1);
      if(!['index.html','app.js','style.css','sw.js','manifest.webmanifest','ekip.svg'].includes(name))return respond(404,{});
      const file=await readFile(new URL(name,root));
      res.setHeader('content-type',name.endsWith('webmanifest')?'application/manifest+json':name.endsWith('svg')?'image/svg+xml':name.endsWith('html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript');
      return res.end(file);
    }
    let body='';for await(const bytes of req)body+=bytes;
    const data=JSON.parse(body||'{}');
    if(path==='/auth/v1/token'){
      const id=accounts[data.email?.split('@')[0]];
      if(!id||data.password!=='TEST-only')return respond(400,{error:'no login'});
      const access=encode({alg:'HS256'})+'.'+encode({sub:id,exp:until(),role:'authenticated'})+'.AAAA';
      sessions.set(access,id);
      return respond(200,{access_token:access,token_type:'bearer',expires_in:3000,refresh_token:'TEST-only',user:{id,email:data.email}});
    }
    const token=req.headers.authorization?.slice(7);
    const uid=sessions.get(token);
    if(!uid)return respond(401,{});
    if(path==='/auth/v1/logout'){sessions.delete(token);return respond(200,{});}
    if(path!=='/rest/v1/rpc/solo_field_command')return respond(404,{});
    const result=await command(uid,data.cmd);
    if(data.cmd.op!=='feed'){
      for(const sock of sockets.clients){
        if(!sock.topic||!sock.uid)continue;
        const hint=(await db.query('select * from public.solo_field_signal where recipient=$1',[sock.uid])).rows[0];
        if(!hint||sock.seq===String(hint.seq))continue;
        sock.seq=String(hint.seq);
        sock.send(JSON.stringify({topic:sock.topic,event:'postgres_changes',payload:{ids:[1],data:{schema:'public',table:'solo_field_signal',type:'UPDATE',columns:[],record:{recipient:sock.uid},old_record:{}}},ref:null}));
      }
    }
    respond(200,result);
  }catch(e){respond(400,{message:e.message,code:e.code});}
});
const sockets=new WebSocketServer({server});
sockets.on('connection',socket=>socket.on('message',raw=>{
  const {event,topic,payload,ref}=JSON.parse(raw.toString());
  let response={};
  if(event==='phx_join'){
    socket.uid=sessions.get(payload.access_token);
    const filter=payload.config.postgres_changes[0];
    if(!socket.uid||filter.filter!=='recipient=eq.'+socket.uid)return socket.close();
    socket.topic=topic;
    response.postgres_changes=[{...filter,id:1}];
  }
  socket.send(JSON.stringify({topic,event:'phx_reply',ref,payload:{status:'ok',response}}));
}));
server.listen(3172,'127.0.0.1',()=>console.log('TEST READY'));
