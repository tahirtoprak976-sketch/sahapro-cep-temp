// Never share queued work between logins. A conflicting daily total needs review.
const db = new Promise((resolve,reject)=>{
  const req=indexedDB.open('solo-field-outbox-v1',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('reports',{keyPath:['uid','task','day']}).createIndex('user','uid');
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);
});
async function transact(fn) {
  const connection=await db;
  return new Promise((resolve,reject)=>{
    const tx=connection.transaction('reports','readwrite');
    const result=fn(tx.objectStore('reports'));
    tx.oncomplete=()=>resolve(result?.result);
    tx.onabort=()=>reject(tx.error);
  });
}
export const list=uid=>transact(s=>s.index('user').getAll(uid));
// Reuse the existing IndexedDB key path. Keep the old string key readable.
function slot(cmd){
  if(cmd.task===null){
    if(cmd.report)return ['edit',cmd.report];
    const {customer,site,activity}=cmd.proposal;
    return ['proposal',cmd.vehicle,...[customer,site,activity].map(x=>x.toLocaleLowerCase('tr-TR').replace(/\s+/g,''))];
  }
  return cmd.vehicle?[cmd.task,cmd.vehicle]:cmd.task;
}
export const enqueue=(uid,cmd)=>transact(s=>s.add({uid,task:slot(cmd),day:cmd.day,cmd}));
export const remove=(uid,cmd)=>transact(s=>{
  const id=[uid,slot(cmd),cmd.day];
  const read=s.get(id);
  read.onsuccess=()=>{if(read.result?.cmd.request===cmd.request)s.delete(id)};
});

// Only replace the exact local proposal. Reuse the request key to avoid a
// second server-side record, even when another tab was online meanwhile.
export const replacePending=(uid,before,after)=>transact(s=>{
  const id=[uid,slot(before),before.day];
  const read=s.get(id);
  read.onsuccess=()=>{
    if(!before.proposal||before.request!==after.request||before.day!==after.day||
      JSON.stringify(read.result?.cmd)!==JSON.stringify(before)){
      s.transaction.abort();
      return;
    }
    s.delete(id);
    s.add({uid,task:slot(after),day:after.day,cmd:after});
  };
});
