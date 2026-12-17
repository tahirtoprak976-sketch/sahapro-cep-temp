// Operational notices only. No accounting or HR writes, no media in browser storage.
const labels={service:'Servis / Lastik',fuel:'Mazot',receipt:'Fiş / fotoğraf',expense:'Masraf',fault:'Arıza',time:'Çalışma saati',leave:'İzin talebi',advance:'Avans talebi'};
const stages={fault:'Arıza var',drop:'Servise bıraktım',quote:'Teklif aldım',done:'İşlem yapıldı'};
const payers={own:'Cebimden',cash:'Şirket nakdi',card:'Şirket kartı',credit:'Veresiye • ödenmedi',unknown:'Bilmiyorum / henüz netleşmedi'};
const options=values=>Object.fromEntries(values.map(t=>[t,t]));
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
  if(d.stage||r.kind==='expense')return [r.vehicle,stages[d.stage],d.action,d.shop,d.position,d.count&&d.count+' adet',d.meter,d.condition,
    d.urgent&&'ACİL',d.kurus&&money(d.kurus),payers[d.payer],d.related&&'Önceki bildirimle bağlantılı'].filter(Boolean).join(' · ');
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
    row.append(el('b',r.details.stage?'Servis / Lastik':labels[r.kind]),el('span',names[r.state],'pill '+r.state));
    entry.append(row,el('p',date(r.day)+' · '+r.worker,'date'),el('b',describe(r),r.details.urgent?'danger':''));
    if(r.note)entry.append(el('p',r.note));
    if(r.feedback)entry.append(el('p','Yönetici · '+r.feedback,'note'));
    if(manager&&r.state==='pending'||r.photo)entry.append(button(manager&&r.state==='pending'?'Talebi incele':'Fotoğrafa bak',()=>open(r.kind,r)));
    list.append(entry);
  }
  board.append(list);
  function open(kind,r){
    const service=kind==='service';
    const title=r?.details.stage?'Servis / Lastik':labels[kind];
    const form=el('form'), request=r?.id||crypto.randomUUID(), review=!!r&&manager&&r.state==='pending';
    const header=el('div','','row'),err=el('p','','problem');err.role='alert';
    header.append(el('h2',title),button('Kapat',closeRequests));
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
    let photo,reviewed,preview,adjust;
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
      if(service)field('stage','Ne oldu?','',stages);
      if(['fuel','fault','service','expense'].includes(kind)){
        if(!fleet.length&&kind!=='expense')form.append(el('p','Araç listesi boş. Yöneticinin önce araç eklemesi gerekiyor.','note'));
        field('vehicle',kind==='expense'?'Araç / makine (varsa)':'Araç / makine','',Object.fromEntries(fleet.map(v=>[v.id,v.label]))).required=kind!=='expense';
      }
      if(service){
        field('action','İşlem','',options(['Lastik','Tamir','Bakım / Onarım','Yedek Parça']));
        field('condition','Araç durumu','',options(['Serviste','Kullanma','Hazır','Kontrol gerekli']));
        field('urgent','Aciliyet','',{yes:'Acil',no:'Normal'});
        for(const [key,label] of [['shop','Usta / servis'],['position','Lastik konumu (örn. sağ ön)'],['count','Lastik adedi'],['meter','Km veya motor saati (birimi yaz)']]){
          const input=field(key,label+' • varsa');input.required=false;input.maxLength=80;
          if(key==='count'){input.inputMode='numeric';input.pattern='[1-9][0-9]?';}
        }
        field('related','Önceki arıza / servis bildirimi (varsa)','',{}).required=false;
        fields.vehicle.onchange=()=>{
          const refs=requests.filter(x=>x.kind==='fault'&&x.details.vehicle===fields.vehicle.value&&x.state!=='rejected');
          fields.related.replaceChildren(new Option('Yeni işlem',''),...refs.map(x=>new Option(date(x.day)+' · '+x.note.slice(0,65),x.id)));
          fields.related.parentElement.hidden=!refs.length;
        };
        fields.vehicle.onchange();
        form.append(el('p','Tehlikede çalışmayı durdur ve sorumluyu hemen ara. Teklif veya servise bırakma gider oluşturmaz.','note'));
      }
      if(service||kind==='expense'){
        field('payer','Ödeme','',payers).required=service;
        if(!service){fields.payer.value='unknown';fields.payer.required=true;}
      }
      if(service){
        const amount=field('amount','Tutar (TL)');amount.inputMode='decimal';amount.placeholder='Örn. 1250,50';
        function show(key,on,required=false){
          const control=fields[key];control.parentElement.hidden=control.disabled=!on;control.required=on&&required;
        }
        adjust=()=>{
          const done=fields.stage.value==='done',quote=fields.stage.value==='quote';
          show('payer',done,true);show('amount',done||quote,done&&fields.payer.value!=='unknown');
          amount.parentElement.firstChild.nodeValue=quote?'Teklif (TL) • varsa':amount.required?'Toplam tutar (TL)':'Tutar (TL) • biliniyorsa';
          show('urgent',!done&&!quote,true);
          for(const k of ['position','count'])show(k,fields.action.value==='Lastik');
        };
        form.addEventListener('change',adjust);adjust();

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
      if(['receipt','expense','fault','fuel','service'].includes(kind)){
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
    const required=!review&&['fault','expense','service'].includes(kind);
    const note=field('note',(review?'Yanıt':'Açıklama')+(required?'':' (isteğe bağlı)'),'textarea');
    note.required=required;note.maxLength=240;note.rows=2;
    if(!review)note.placeholder='Yaz veya klavyenin mikrofonunu kullan';
    form.append(el('p','İnternet gerekir. Kimlik, banka veya sağlık bilgisi ekleme. Bu bildirim otomatik ödeme, stok, izin ya da puantaj kaydı oluşturmaz.','date'));
    if(review||service||['advance','expense'].includes(kind)){
      const l=el('label','','check');reviewed=el('input');reviewed.type='checkbox';reviewed.required=true;
      l.append(reviewed,el('span',review?'Bildirimi ve kararımı kontrol ettim.':service?'İşlemi ve ödeme durumunu kontrol ettim.':'Tutarı kontrol ettim.'));form.append(l);
      form.oninput=e=>{
        if(e.target!==reviewed)reviewed.checked=false;
        if(review)note.required=fields.state.value==='rejected';
      };
    }
    form.append(err,submit);
    form.onsubmit=async e=>{
      e.preventDefault();if(submit.disabled)return;
      if(!navigator.onLine){err.textContent='Bağlantı yok. Formu açık tut ve bağlanınca yeniden gönder.';return;}
      const v=Object.fromEntries(Object.entries(fields).filter(([,f])=>!f.disabled).map(([k,f])=>[k,f.value.trim()]));
      const details={};
      const cmd=review?{op:'review_request',request,state:v.state,reviewed:reviewed.checked,note:v.note}:
        {op:'send_request',kind,request,day:today,details,note:v.note};
      if(!review){
        if(service){
          cmd.kind=v.stage==='done'?'expense':'fault';
          for(const key of ['stage','vehicle','shop','condition','action','count','position','meter','related'])if(v[key])details[key]=v[key];
          if(cmd.kind==='fault')details.urgent=v.urgent==='yes';
          if(v.amount)details.kurus=units(v.amount,2);
        }
        if(cmd.kind==='expense'){
          if(v.vehicle)details.vehicle=v.vehicle;
          if(v.payer)details.payer=v.payer;
        }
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
      }catch(e){err.textContent=cmd.kind==='expense'&&e.message==='FIELD_CONFLICT'?'Aynı masraf bildirilmiş olabilir. Tutarı değiştirme. Bildirimlerini kontrol et ve iki ayrı işlemse yöneticine bildir.':explain(e);}
      finally{submit.disabled=false;void sync(s);}
    };
    dialog.showModal();dialog.scrollTop=0;
  }
}
