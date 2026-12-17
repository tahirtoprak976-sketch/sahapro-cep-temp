import {whole} from './work-cash.js';
// Only a flattened customer copy leaves this dialog. No notes, price, directory or reusable signature.
const node=(tag,txt='',cls='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=txt;return e;};
function button(label,fn,cls){
 const b=node('button',label,cls);b.type='button';b.onclick=fn;return b;
}
const fmt=n=>n.toLocaleString('tr-TR',{maximumFractionDigits:3});
const serial=id=>'SF-'+id.slice(0,13).toUpperCase();
const date=d=>d.split('-').reverse().join('.');
const dialog=document.querySelector('#requests');
const close=()=>{dialog.close();dialog.replaceChildren();};
const width=1000,height=1414;
function renderPage(rows,pad){
 const c=node('canvas');c.width=width;c.height=height;
 const ctx=c.getContext('2d');
 ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);
 function line(text,y,size,bold=false,color='#102b43'){
  ctx.fillStyle=color;ctx.font=(bold?'bold ':'')+size+'px sans-serif';
  ctx.fillText(text,62,y,876);
 }
 line('MURATOĞLU HAFRİYAT',90,34,true);
 line('Dijital İş Fişi',180,58,true);
 ctx.fillStyle='#eea72e';ctx.fillRect(62,213,876,5);
 rows.forEach(([key,value],i)=>{
  line(key,266+i*108,23,true,'#46647c');
  line(value,309+i*108,33,true);
 });
 line('Teslim alanın imzası',1130,24);
 ctx.drawImage(pad,62,1140,520,161);
 line('Yalnız iş ve miktar teyididir. Fatura, irsaliye veya tahsilat belgesi değildir.',1341,22);
 line('SAHAPRO   /   SAHA                                             1 / 1',1385,18);
 const jpeg=c.toDataURL('image/jpeg',.88).split(',')[1];
 if(jpeg.length>373330)throw Error('FIELD_PHOTO');
 return jpeg;
}
// One A4 page. Embed the exact reviewed JPEG, without re-encoding it at reprint time.
function pdf(jpeg,id){
 const bytes=Uint8Array.from(atob(jpeg),c=>c.charCodeAt(0)),encoder=new TextEncoder();
 const chunks=[],offsets=[0];let size=0;
 function put(v){const part=typeof v==='string'?encoder.encode(v):v;chunks.push(part);size+=part.length;}
 function object(n,body){offsets.push(size);put(n+' 0 obj\n'+body);}
 put('%PDF-1.4\n');
 object(1,'<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
 object(2,'<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
 object(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im 4 0 R >> >> /Contents 5 0 R >>\nendobj\n');
 object(4,'<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.length+' >>\nstream\n');
 put(bytes);put('\nendstream\nendobj\n');
 const ops='q 595 0 0 842 0 0 cm /Im Do Q\n';
 object(5,'<< /Length '+ops.length+' >>\nstream\n'+ops+'endstream\nendobj\n');
 const start=size;
 put('xref\n0 6\n0000000000 65535 f \n');
 for(const n of offsets.slice(1))put(String(n).padStart(10,'0')+' 00000 n \n');
 put('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
 return new File(chunks,serial(id)+'.pdf',{type:'application/pdf'});
}
function showCopy(jpeg,id){
 const file=pdf(jpeg,id),img=node('img','','signedCopy'),bar=node('div','','actions');
 img.src='data:image/jpeg;base64,'+jpeg;img.alt='İş fişi '+serial(id);
 function download(){
  const a=node('a');a.href=URL.createObjectURL(file);a.download=file.name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
 }
 bar.append(button('PDF indir',download,'primary'));
 if(navigator.canShare?.({files:[file]}))bar.append(button('Paylaş',async()=>{
  try{await navigator.share({files:[file]});}catch(e){if(e.name!=='AbortError')download();}
 }));
 bar.append(button('Kapat',close));
 dialog.replaceChildren(img,bar,node('p','İş fişi kayıtlı. Tekrar paylaşmak yeni bir iş oluşturmaz.','date'));
 if(!dialog.open)dialog.showModal();
 dialog.scrollTop=0;
}
function prepare(s,r,a,remaining,{rpc,explain,sync}){
 const form=node('form'),id=crypto.randomUUID(),err=node('p','','problem');
 const add=(text,value,max=80)=>{
  const box=node('label',text),field=node('input');field.required=true;field.maxLength=max;field.value=value;
  box.append(field);form.append(box);return field;
 };
 const customer=add('Müşteri',a.customer||'',120);customer.readOnly=!!a.customer;
 const qty=add('Bu fişe giren miktar • '+r.unit,String(remaining/1000).replace('.',','));
 qty.inputMode='decimal';
 const receiver=add('Teslim alan ad soyad','',70);
 const head=node('div','','row');head.append(node('h2','İş fişi hazırla'),button('Kapat',close));
 const preview=node('button','Müşteriye göster','primary');form.append(err,preview);
 dialog.replaceChildren(head,node('p',a.site+' · '+r.vehicle),node('p','Günlük toplam '+fmt(r.quantity)+' '+r.unit+' • Fişe kalan '+fmt(remaining/1000)+' '+r.unit,'note'),form);
 if(!dialog.open)dialog.showModal();
 dialog.scrollTop=0;
 form.onsubmit=e=>{
  e.preventDefault();
  const amount=qty.value.trim().replace(',','.'),n=Number(amount),name=receiver.value.trim();
  if(!customer.value.trim()||name.length<2||!/^\d{1,5}(\.\d{1,3})?$/.test(amount)||n<=0||Math.round(n*1000)>remaining||whole(r.unit)&&!Number.isInteger(n)){
    err.textContent='Müşteriyi, teslim alanı ve kalan miktarı kontrol et.';return;
  }
  const rows=[['Fiş numarası',serial(id)],['İş tarihi',date(r.day)],['Müşteri',customer.value.trim()],['Şantiye',a.site],
    ['Araç / makine',r.vehicle],['Yapılan iş',a.activity],['Bu fişin miktarı',fmt(n)+' '+r.unit],['Teslim alan',name]];
  const face=node('div','','ticket'),pad=node('canvas'),bar=node('div','','actions');
  pad.width=840;pad.height=260;pad.setAttribute('aria-label','Teslim alan imzası');
  const ctx=pad.getContext('2d');ctx.lineWidth=5;ctx.lineCap='round';ctx.strokeStyle='#13283b';
  let drawing=false,distance=0,x,y;
  function point(e){const z=pad.getBoundingClientRect();return [(e.clientX-z.left)*pad.width/z.width,(e.clientY-z.top)*pad.height/z.height];}
  pad.onpointerdown=e=>{if(!e.isPrimary)return;pad.setPointerCapture(e.pointerId);drawing=true;err.textContent='';[x,y]=point(e);};
  pad.onpointermove=e=>{
    if(!drawing||!e.isPrimary)return;
    const [u,v]=point(e);ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();distance+=Math.hypot(u-x,v-y);x=u;y=v;
  };
  pad.onlostpointercapture=pad.onpointercancel=pad.onpointerup=()=>{drawing=false;};
  for(const [label,value] of rows)face.append(node('span',label),node('b',value));
  const submit=button('İmzala ve gönder',async()=>{
    if(distance<45){err.textContent='Önce teslim alan kişi imzalamalı.';return;}
    submit.disabled=reset.disabled=true;err.textContent='';
    try{
      const photo=renderPage(rows,pad);
      await rpc(s,{op:'send_request',kind:'receipt',request:id,day:r.day,note:'',photo,
       details:{slip:r.id,rev:r.revision,qty:n,prior:(Math.round(r.quantity*1000)-remaining)/1000,receiver:name}});
      if(submit.isConnected)showCopy(photo,id);
    }catch(e){err.textContent=explain(e)+' Bildirimlerim listesini kontrol et.';}
    finally{submit.disabled=reset.disabled=false;void sync(s);}
  },'primary');
  const reset=button('Temizle',()=>{distance=0;ctx.clearRect(0,0,pad.width,pad.height);});
  bar.append(reset,button('Vazgeç',close));err.textContent='';
  dialog.replaceChildren(node('h2','Muratoğlu Hafriyat'),face,node('p','Yukarıdaki iş ve miktarı teyit ediyorum. İmzalı nüsha işletmeye iletilir.','date'),pad,bar,err,submit);
  dialog.scrollTop=0;
 };
}
export function addSlips(el,s,r,a,api){
 const rev=r.state==='pending'?r.revision:r.revision-1;
 const slips=(s.data.slips||[]).filter(x=>x.slip===r.id);
 const left=slips.filter(x=>x.rev===rev).reduce((n,x)=>n-Math.round(x.qty*1000),Math.round(r.quantity*1000));
 if(!s.data.manager&&r.state==='pending'&&r.day===s.data.today&&left>0){
   el.append(node('p','Fişe kalan '+fmt(left/1000)+' '+r.unit+' · Yönetici onayından önce imzalat.','date'),button('İş fişi hazırla',()=>prepare(s,r,a,left,api),'secondary'));
 }
 for(const x of slips){
  const stale=x.rev!==rev||['correct','rejected'].includes(r.state);
  el.append(button((stale?'Eski bildirim • ':'')+serial(x.id)+' · '+fmt(x.qty)+' '+r.unit+' · PDF',async()=>{
    try{
      const {jpeg}=await api.rpc(s,{op:'evidence',request:x.id});
      if(stale&&!confirm('Bu fiş güncel iş için geçerli olmayabilir. Eski nüshayı görüntüle?'))return;
      showCopy(jpeg,x.id);
    }catch(e){alert(api.explain(e));}
  }));
 }
}
