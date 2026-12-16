// Operational notices only. No accounting or HR writes, no media in browser storage.
const labels={fuel:'Mazot',receipt:'Fiş / fotoğraf',expense:'Masraf',fault:'Arıza',time:'Çalışma saati',leave:'İzin talebi',advance:'Avans talebi'};
const leaveTypes={annual:'Yıllık izin',personal:'Mazeret',unpaid:'Ücretsiz izin',other:'Diğer'};
const dialog=document.querySelector('#requests');
function el(tag,txt='',cls=''){
  const node=document.createElement(tag);node.textContent=txt;node.className=cls;return node;
}
function button(title,run,cls=''){
  const b=el('button',title,cls);b.type='button';b.onclick=run;return b;
}
const date=d=>d.split('-').reverse().join('.');
const ml=n=>(n/1000).toLocaleString('tr-TR')+' L';
const money=n=>(n/100).toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2})+' TL';
function units(value,digits){
  const parts=value.trim().replace(',','.').split('.');
  if(parts.length>2||!/^\d{1,9}$/.test(parts[0])||parts.length===2&&(!/^\d+$/.test(parts[1])||parts[1].length>digits))return 0;
  return Number(parts[0]+(parts[1]||'').padEnd(digits,'0'));
}
function describe(r){
  const d=r.details;
  switch(r.kind){
    case 'time':return d.start+' – '+d.end+' · '+d.rest+' dk mola';
    case 'leave':return leaveTypes[d.category]+' · '+date(d.start)+' – '+date(d.end);
    case 'fuel':return r.vehicle+' · '+ml(d.ml)+(d.source==='station'?' · İstasyondan':' · Depodan');
    case 'fault':return r.vehicle+(d.urgent?' · ACİL':'');
    case 'advance':case 'expense':return money(d.kurus);
    default:return 'Fotoğraf eklendi';
  }
}
async function jpeg(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>16*1024*1024)throw Error('FIELD_PHOTO');
  const image=await createImageBitmap(file).catch(()=>null);
  if(!image)throw Error('FIELD_PHOTO');
  try{
    const c=el('canvas'),ctx=c.getContext('2d');
    for(const max of [1440,1100,800,600]){
      const scale=Math.min(1,max/Math.max(image.width,image.height));
      c.width=Math.max(1,Math.round(image.width*scale));c.height=Math.max(1,Math.round(image.height*scale));
      ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(image,0,0,c.width,c.height);
      const data=c.toDataURL('image/jpeg',.81).split(',')[1];
      if(data.length<373330)return data;
    }
    throw Error('FIELD_PHOTO');
  }finally{image.close();}
}
export function closeRequests(){dialog.close();dialog.replaceChildren();}
export function showRequests(board,s,{rpc,sync,explain,requests}){
  const {manager,today,fleet}=s.data;
  if(!manager){
    const grid=el('div','','choices');
    for(const [kind,label] of Object.entries(labels))grid.append(button(label,()=>open(kind)));
    board.append(grid);
  }
  if(!requests.length)return;
  const list=el('details','','inbox');
  const pending=requests.filter(r=>r.state==='pending');
  list.open=s.inboxOpen??(manager&&pending.length>0);
  list.ontoggle=()=>{if(list.isConnected)s.inboxOpen=list.open;};
  list.append(el('summary','Saha ve talepler · '+pending.length+' bekliyor'));
  const names={accepted:'İncelendi',pending:'Bekliyor',rejected:'Reddedildi'};
  for(const r of [...pending,...requests.filter(r=>r.state!=='pending')]){
    const entry=el('article'),row=el('div','','row');
    row.append(el('b',labels[r.kind]),el('span',names[r.state],'pill '+r.state));
    entry.append(row,el('p',date(r.day)+' · '+r.worker,'date'),el('b',describe(r),r.details.urgent?'danger':''));
    if(r.note)entry.append(el('p',r.note));
    if(r.feedback)entry.append(el('p','Yönetici · '+r.feedback,'note'));
    if(manager&&r.state==='pending'||r.photo)entry.append(button(manager&&r.state==='pending'?'Talebi incele':'Fotoğrafa bak',()=>open(r.kind,r)));
    list.append(entry);
  }
  board.append(list);
  function open(kind,r){
    const form=el('form'), request=r?.id||crypto.randomUUID(), review=!!r&&manager&&r.state==='pending';
    const header=el('div','','row'),err=el('p','','problem');err.role='alert';
    header.append(el('h2',labels[kind]),button('Kapat',closeRequests));
    dialog.replaceChildren(header,form);
    form.append(el('p',date(r?.day||today)+(r?' · '+r.worker:' · Bugün'),'date'));
    const fields={};
    function field(name,title,type='text',options){
      const box=el('label',title);
      const control=fields[name]=el(options?'select':type==='textarea'?'textarea':'input');
      if(options)control.replaceChildren(new Option('Seç',''),...Object.entries(options).map(([id,title])=>new Option(title,id)));
      else if(type!=='textarea')control.type=type;
      control.required=true;control.name=name;
      box.append(control);form.append(box);
      return control;
    }
    const submit=el('button',review?'Kararı ilet':'Yöneticiye gönder','primary');
    let photo,reviewed,preview;
    if(r){
      form.append(el('h2',describe(r)),el('p',r.note));
      if(r.photo){
        const image=el('img');image.alt='Saha fotoğrafı';
        form.append(image);
        submit.disabled=true;
        image.onload=()=>{submit.disabled=false;};
        image.onerror=()=>{err.textContent='Fotoğraf açılamadı.';};
        rpc(s,{op:'evidence',request}).then(res=>{if(form.isConnected)image.src='data:image/jpeg;base64,'+res.jpeg;})
          .catch(e=>{err.textContent=explain(e);});
      }
      if(!review){form.append(err);dialog.showModal();return;}
      field('state','İnceleme sonucu','',{accepted:'İnceledim',rejected:'Reddet'});
    }else{
      if(['fuel','fault'].includes(kind)){
        if(!fleet.length)form.append(el('p','Araç listesi boş. Yöneticinin önce araç eklemesi gerekiyor.','note'));
        field('vehicle','Araç / makine','',Object.fromEntries(fleet.map(v=>[v.id,v.label])));
      }
      if(kind==='fuel'){
        field('source','Nereden aldın?','',{depot:'İşletme deposu',station:'Akaryakıt istasyonu'});
        field('litres','Alınan mazot (litre)').inputMode='decimal';
      }
      if(kind==='fault'){
        field('urgent','Durum','',{yes:'Acil',no:'Normal'});
        form.append(el('p','Acil tehlikede çalışmayı durdur ve sorumluya doğrudan haber ver.','note'));
      }
      if(['expense','advance'].includes(kind)){
        const a=field('amount','Tutar (TL)');a.inputMode='decimal';a.placeholder='Örn. 1250,50';
      }
      if(kind==='leave'){
        field('category','İzin türü','',leaveTypes);
        const first=field('start','İlk izin günü','date'),last=field('end','Son izin günü','date');
        first.min=last.min=today;first.oninput=()=>{last.min=first.value||today;};
      }
      if(kind==='time'){
        form.append(el('p','Bugünkü kendi çalışma süreni gir. Makine saatini buraya yazma.','date'));
        field('start','Başlangıç','time');field('end','Bitiş','time');
        const rest=field('rest','Toplam mola (dakika)','number');rest.min=0;rest.max=1439;
      }
      if(['receipt','expense','fault','fuel'].includes(kind)){
        photo=field('imageFile','Fotoğraf'+(kind==='receipt'?'':' (isteğe bağlı)'),'file');
        photo.required=kind==='receipt';photo.accept='image/jpeg,image/png,image/webp';
        photo.className='pickFile';
        const choose=el('span','Fotoğraf çek veya seç','pickPhoto');
        photo.parentElement.append(choose);
        const remove=button('Fotoğrafı kaldır',()=>{
          photo.value='';preview.removeAttribute('src');preview.hidden=remove.hidden=true;
          choose.textContent='Fotoğraf çek veya seç';
        });
        preview=el('img','','previewPhoto');preview.alt='Gönderilecek fotoğraf';preview.hidden=remove.hidden=true;
        form.append(preview,remove);
        photo.onchange=async()=>{
          preview.hidden=remove.hidden=true;err.textContent='';choose.textContent='Fotoğraf çek veya seç';
          const file=photo.files[0];if(!file)return;
          try{
            const data=await jpeg(file);
            if(photo.files[0]===file){preview.src='data:image/jpeg;base64,'+data;preview.hidden=remove.hidden=false;choose.textContent='Fotoğrafı değiştir';}
          }catch(e){if(photo.files[0]===file){photo.value='';err.textContent=explain(e);}}
        };
      }
    }
    const required=!review&&['fault','expense'].includes(kind);
    const note=field('note',(review?'Yanıt':'Açıklama')+(required?'':' (isteğe bağlı)'),'textarea');
    note.required=required;note.maxLength=240;note.rows=2;
    if(!review)note.placeholder='Yaz veya klavyenin mikrofonunu kullan';
    form.append(el('p','İnternet gerekir. Kimlik, banka veya sağlık bilgisi ekleme. Bu bildirim otomatik ödeme, stok, izin ya da puantaj kaydı oluşturmaz.','date'));
    if(review||['advance','expense'].includes(kind)){
      const l=el('label','','check');reviewed=el('input');reviewed.type='checkbox';reviewed.required=true;
      l.append(reviewed,el('span',review?'Bildirimi ve kararımı kontrol ettim.':'Tutarı kontrol ettim.'));form.append(l);
      form.oninput=e=>{
        if(e.target!==reviewed)reviewed.checked=false;
        if(review)note.required=fields.state.value==='rejected';
      };
    }
    form.append(err,submit);
    form.onsubmit=async e=>{
      e.preventDefault();if(submit.disabled)return;
      if(!navigator.onLine){err.textContent='Bağlantı yok. Formu açık tut ve bağlanınca yeniden gönder.';return;}
      const v=Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,f.value.trim()]));
      const details={};
      const cmd=review?{op:'review_request',request,state:v.state,reviewed:reviewed.checked,note:v.note}:
        {op:'send_request',kind,request,day:today,details,note:v.note};
      if(!review){
        if(kind==='time')Object.assign(details,{start:v.start,end:v.end,rest:Number(v.rest)});
        if(kind==='leave')Object.assign(details,{start:v.start,end:v.end,category:v.category});
        if(kind==='fuel')Object.assign(details,{vehicle:v.vehicle,source:v.source,ml:units(v.litres,3)});
        if(kind==='fault')Object.assign(details,{vehicle:v.vehicle,urgent:v.urgent==='yes'});
        if(['expense','advance'].includes(kind))details.kurus=units(v.amount,2);
        if(!details.kurus&&v.amount||!details.ml&&v.litres||details.ml>99999999){err.textContent='Pozitif değer gir. Binlik ayırıcı kullanma.';return;}
        if(photo?.files.length){
          if(preview.hidden){err.textContent='Fotoğrafın yüklenmesini bekle.';return;}
          cmd.photo=preview.src.split(',')[1];
        }
      }
      submit.disabled=true;
      try{
        await rpc(s,cmd);
        if(form.isConnected){s.inboxOpen=true;closeRequests();}
      }catch(e){err.textContent=explain(e);}
      finally{submit.disabled=false;void sync(s);}
    };
    dialog.showModal();dialog.scrollTop=0;
  }
}
