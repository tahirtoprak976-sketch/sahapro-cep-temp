import {isPhysicalWork,isBillingOnly} from './work-role.js';
import {isIncludedLoading} from './included-loading-core.js';
import {isActive,todayStr} from './core.js';
import {esc,trDate} from './ui.js';
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export function personnelWorkspace(data,id,today=todayStr()){
 const person=(data.personnel||[]).find(p=>p.id===id&&!p.deleted_at);if(!person)return null;
 const active=isActive(person)&&person.active!==false,encoded=encodeURIComponent(id);
 const links=active?{leave:'#/izin-puantaj?pid='+encoded+'&tab=izin',attendance:'#/izin-puantaj?pid='+encoded+'&tab=puantaj',payroll:'#/puantaj/'+encoded,event:'#/personel/hareket?pid='+encoded}:{};
 const vehicles=(data.vehicles||[]).filter(v=>isActive(v)&&v.active!==false&&v.assignee_id===id);
 const works=(data.work_records||[]).filter(w=>isActive(w)&&isPhysicalWork(w)&&w.status!=='İptal'&&w.personnel_id===id&&validDate(w.date)&&w.date<=today).sort((a,b)=>b.date.localeCompare(a.date)||String(b.created_at||'').localeCompare(String(a.created_at||''))||String(a.id).localeCompare(String(b.id))).slice(0,3);
 return {person,active,links,vehicles,works};
}
export function personnelWorkspaceHTML(m){if(!m)return '<p>Personel bulunamadı.</p>';return `<h2>Personel çalışma dosyası</h2><p class="small muted">İzin, fiilî saat ve maaş kayıtları ayrı izlenir.</p><div class="personnel-workspace-actions">${Object.entries(m.links).map(([k,h])=>`<a class="btn ${k==='leave'?'primary':''}" data-personnel-action="${k}" href="${esc(h)}">${{leave:'İzin ve belgeler',attendance:'Fiilî saat puantajı',payroll:'Maaş / puantaj',event:'Personel hareketi'}[k]}</a>`).join('')}</div>${!m.active?'<p class="small">Personel pasif; yeni işlem kısayolları kapalı.</p>':''}<h3>Zimmetli araçlar</h3><div data-personnel-vehicles>${m.vehicles.map(v=>`<a class="btn ghost" href="#/filo/${encodeURIComponent(v.id)}">${esc(v.name||v.plate||'Araç')}</a>`).join('')||'<p class="small muted">Aktif zimmetli araç kaydı yok.</p>'}</div><h3>Son işler</h3><div data-personnel-recent>${m.works.map(w=>`<a class="personnel-workspace-work" href="#/isler/${encodeURIComponent(w.id)}">${esc(trDate(w.date))} · ${esc(w.work_type||'İş')}${isIncludedLoading(w)?'<span class="small">Nakliye bedeline dahil · süre belirtilmedi</span>':''}<span class="small muted">İş kaydını aç</span></a>`).join('')||'<p class="small muted">Geçerli tarihli iş kaydı yok.</p>'}</div><p class="tiny muted">İş veya makine saati, personelin fiilî çalışma ve fazla mesai saati yerine geçmez. İzin bakiyesi ve imzalı belgeler İzin ve belgeler ekranındadır.</p><button class="btn sm" data-personnel-refresh>Dosyayı yenile</button>`;}
export async function mountPersonnelWorkspace(ctx,id){const holder=ctx.root.querySelector('[data-personnel-workspace]');if(!holder)return;let serial=0;const update=async()=>{const own=++serial;try{const data=await ctx.db.dumpAll();if(holder.isConnected&&own===serial){holder.innerHTML=personnelWorkspaceHTML(personnelWorkspace(data,id));holder.querySelector('[data-personnel-refresh]')?.addEventListener('click',update);
const p=personnelWorkspace(data,id)?.person;
if(p&&localStorage.getItem('sp_role')==='boss'){
 const panel=document.createElement('section');holder.prepend(panel);
 (await import('./personnel-legal/centre-ui.js')).mountCentre(panel,data,p,ctx.db);
}}}catch(e){if(holder.isConnected)holder.textContent='Personel dosyası okunamadı; ekranı yeniden açın.';console.error(e);}};await update();}
