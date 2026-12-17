import {units} from './src/work-cash.js';
// Local administrator tool. Input via stdin, no network, no privileged keys.
import {pathToFileURL} from 'node:url';
import {customerLabel} from '../js/driver-customer.js';
import {isActive} from '../js/core.js';

function requireValid(ok,reason){
  if(!ok)throw Error(reason);
}
function value(s){
  requireValid(typeof s==='string'&&s.trim()===s&&s.length&&s.length<=100&&!/[\u0000-\u001f\u007f]/u.test(s),'Boş, uzun veya geçersiz alan');
  return "'"+s.replaceAll("'","''")+"'";
}
function uuid(s){
  requireValid(typeof s==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(s),'UUID geçersiz');
  return value(s);
}
function find(list,id){
  const matches=list.filter(r=>r.id===id);
  requireValid(matches.length===1&&isActive(matches[0])&&matches[0].active!==false,'Tek bir etkin kayıt gerekli');
  return matches[0];
}
function date(s){
  requireValid(typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s,'Geçersiz tarih');
  return value(s);
}
// Create the initial roster only. Deliberately no upsert or reassignment.
export function prepare({managerUid,workers,tasks,data}){
  requireValid(workers?.length>0&&Array.isArray(tasks),'Ekip ve görev listesi gerekli');
  const lines=['begin;','set local standard_conforming_strings = on;',
    'insert into solo_field.access(uid,is_manager) values ('+uuid(managerUid)+',true);'];
  const roster=new Set(),ids=new Set([managerUid]);
  for(const w of workers){
    const p=find(data.personnel,w.personnelId);
    requireValid(!roster.has(p.id)&&!ids.has(w.uid),'Mükerrer hesap veya personel');
    roster.add(p.id); ids.add(w.uid);
    lines.push('insert into solo_field.access(uid,personnel_id,worker) values ('+uuid(w.uid)+','+value(p.id)+','+value(p.name)+');');
  }
  // Explicit pilot fleet. Everyone sees the same active vehicles, never assignees.
  const fleet=new Set();
  for(const v of data.vehicles){
    if(!isActive(v)||v.active===false)continue;
    requireValid(!fleet.has(v.id),'Mükerrer araç');
    fleet.add(v.id);
    const label=[v.name,v.plate].filter(Boolean).join(' · ');
    lines.push('insert into solo_field.fleet(id,label) values ('+value(v.id)+','+value(label)+');');
  }
  requireValid(fleet.size>0,'Etkin araç gerekli');
  // Only the selected pilot subset is allowed in the manager's matching list.
  const active=r=>isActive(r)&&r.active!==false;
  const customers=(data.customers||[]).filter(active);
  const labels=new Set();
  for(const c of customers){
    find(customers,c.id);
    if(c.parent_customer_id)find(customers,c.parent_customer_id);
    const label=customerLabel(c,customers);
    requireValid(!labels.has(label),'Aynı adlı müşterileri önce ayırt edin');
    labels.add(label);
    lines.push('insert into solo_field.party_ref(id,name,label) values ('+[c.id,c.name,label].map(value).join(',')+');');
  }
  for(const site of data.sites.filter(active)){
    if(!site.customer_id||!customers.some(c=>c.id===site.customer_id))continue;
    find(data.sites,site.id);
    lines.push('insert into solo_field.site_ref(id,party,name) values ('+[site.id,site.customer_id,site.name].map(value).join(',')+');');
  }
  const seen=new Set();
  for(const t of tasks){
    const p=find(data.personnel,t.personnelId);
    const s=find(data.sites,t.siteId);
    requireValid(roster.has(p.id),'Görev sahibi ekipte yok');
    requireValid(t.starts<=t.ends&&units.includes(t.unit),'Tarih aralığı veya birim geçersiz');
    requireValid(!seen.has(t.id)&&!tasks.some(x=>x!==t&&x.personnelId===p.id&&x.siteId===s.id&&x.activity===t.activity&&x.starts<=t.ends&&x.ends>=t.starts),'Çakışan görev');
    seen.add(t.id);
    const cols=[uuid(t.id),...[p.id,s.id,s.name,p.name,t.activity,t.unit].map(value),date(t.starts),date(t.ends)];
    lines.push('insert into solo_field.assignment(id,personnel_id,site_id,site,worker,activity,unit,starts,ends) values ('+cols.join(',')+');');
  }
  return [...lines,'commit;',''].join('\n');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  let input='';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin)input+=chunk;
  try{process.stdout.write(prepare(JSON.parse(input)));}
  catch(e){console.error(e instanceof SyntaxError?'Geçersiz JSON':e.message);process.exitCode=1;}
}
