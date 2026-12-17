// Decisions are server-authorized. HTML templates never interpolate record values.
const byId=id=>document.getElementById(id);
const option=(select,label,value)=>select.add(new Option(label,value));
const div=(tag,content,cls='')=>{
  const el=document.createElement(tag);el.textContent=content;el.className=cls;return el;
};
function control(label,run,cls=''){
  const el=div('button',label,cls);el.type='button';el.onclick=run;return el;
}
export function closeTeam(){
  const dialog=byId('teamDialog');
  dialog.close();dialog.replaceChildren();
}
export function showTeam(s,{rpc,sync,active,explain}){
  const dialog=byId('teamDialog');
  let busy=false;
  let tab='staff';
  const title={staff:'Personel',vehicle:'Araçlar',party:'Müşteri',site:'Şantiye',assign:'Görev'};
  function draw(message=''){
    if(!active())return;
    dialog.replaceChildren();
    const header=div('div','','row');
    const exit=control('Kapat',closeTeam);
    header.append(div('h2','Saha yönetimi'),exit);dialog.append(header);
    const tabs=div('div','','tabs');
    for(const [key,label] of Object.entries(title)){
      tabs.append(control(label,()=>{if(!busy){tab=key;draw();}},key===tab?'selected':''));
    }
    const status=div('p',message,'feedback');status.role='status';
    dialog.append(tabs,status);
    const {fleet,directory,team,today,tasks}=s.data;
    const form=document.createElement('form');
    function select(label,values){
      const l=div('label',label),box=div('select','');
      l.append(box);box.required=true;
      option(box,'Seçin','');
      for(const [id,name] of values)option(box,name,id);
      form.append(l);return box;
    }
    function input(label,tip){
      const l=div('label',label),el=div('input','');
      el.placeholder=tip;el.maxLength=90;el.required=true;el.autocomplete='off';
      l.append(el);form.append(l);return el;
    }
    let person,place,day,unit,customer;
    if(tab==='assign'){
      person=select('Etkin personel',team.filter(x=>x.active).map(p=>[p.id,p.label]));
      place=select('Şantiye',directory.sites.map(v=>[v.id,v.name+' · '+directory.customers.find(c=>c.id===v.party)?.label]));
      day=input('Görev günü','');day.type='date';day.value=day.min=today;
      unit=select('Önerilen birim',['Sefer','Saat','Ton','Yevmiye'].map(u=>[u,u]));
    }
    if(tab==='site')customer=select('Müşteri',directory.customers.map(c=>[c.id,c.label]));
    const name=input(({staff:'Personelin görünen adı',vehicle:'Plaka veya makine adı',party:'Müşteri adı',site:'Şantiye adı',assign:'Yapılacak iş'})[tab],
      ({staff:'Ad veya ayırt edici kısa ad',vehicle:'Örn. Kamyon 01',party:'Firma adı',site:'Şantiye veya konum',assign:'Örn. temel kazısı'})[tab]);
    const submit=div('button',tab==='assign'?'Görevi gönder':title[tab]+' ekle','primary');form.append(submit);
    dialog.append(form);
    const detail=div('div','');
    dialog.append(detail);
    async function save(cmd){
      if(busy||!active())return;
      busy=true;status.textContent='Kontrol ediliyor…';
      try{
        const result=await rpc(s,cmd);
        if(!active()||!dialog.open||!status.isConnected)return;
        if(result.code){
          status.replaceChildren(div('strong','24 saat geçerli · Tek kullanımlık'),
            div('p','Bu kodu yalnız ilgili kişiye özel olarak iletin. Ekip grubuna göndermeyin. Yeni kod kullanıldığında eski cihaz kapanır.'));
          const code=document.createElement('textarea');code.readOnly=true;code.value=result.code;code.rows=2;code.onclick=()=>code.select();
          const copy=control('Kodu kopyala',async()=>{
            try{await navigator.clipboard.writeText(code.value);copy.textContent='Kopyalandı';}
            catch{code.select();copy.textContent='Kodu seçip kopyalayın';}
          },'primary');
          status.append(code,copy);status.scrollIntoView({block:'nearest'});
        }
        s.data=await rpc(s,{op:'feed'});
        if(dialog.open&&status.isConnected&&active()){
          const code=result.code?[...status.childNodes]:null;
          draw(code?"":"Kaydedildi.");
          if(code)dialog.querySelector(".feedback").replaceChildren(...code);
        }
      }catch(e){
        if(active()&&status.isConnected&&!status.querySelector('textarea'))status.textContent=explain(e);
      }finally{busy=false;void sync(s);}
    }
    form.onsubmit=e=>{
      e.preventDefault();
      const cmd={op:tab,label:name.value.trim()};
      if(!cmd.label)return;
      if(tab==='assign')Object.assign(cmd,{id:person.value,site:place.value,unit:unit.value,day:day.value});
      if(tab==='site')cmd.party=customer.value;
      void save(cmd);
    };
    const desc={
      staff:'Önce ekip üyesini ekleyin. Cihaz kodunu yalnız o kişiye verin.',
      vehicle:'Bu listedeki araçları bütün ekip seçebilir. Zimmet gerekmez.',
      party:'Yalnız yöneticinin eşleştirme listesi. SOLO carisi açılmaz.',
      site:'Şantiyeler başlangıçta yalnız yöneticiye görünür. Personele açtığınız müşteri ve şantiye adları Yeni iş bildir ekranında seçilir.',
      assign:'Önce araç, müşteri ve şantiye ekleyin. Görevler etkin personelin kendi ekranına gider.'
    };
    detail.append(div('p',desc[tab],'date'));
    function row(label,statusText){
      const item=div('article','');
      item.append(div('b',label),div('p',statusText,'date'));
      const actions=div('div','','actions');item.append(actions);detail.append(item);return actions;
    }
    if(tab==='staff')for(const p of team){
      const buttons=row(p.label,(p.active?'Bağlı':'Bağlı cihaz yok')+(p.invited?' · Davet bekliyor':''));
      buttons.append(control('Cihaz kodu ver',()=>{
        if(confirm(p.label+' için yeni kod oluşturulsun mu? Bu kişiye ait önceki kullanılmamış kod geçersiz olur.'))void save({op:'invite',id:p.id});
      }));
      if(p.invited)buttons.append(control('Daveti iptal et',()=>save({op:'cancel_invite',id:p.id})));
      if(p.active)buttons.append(control('Erişimi kapat',()=>{
        if(confirm(p.label+' için saha erişimi ve bekleyen cihaz kodu kapatılsın mı?'))void save({op:'disable',id:p.id});
      },'danger'));
    }
    if(tab==='vehicle')for(const v of fleet)row(v.label,'Etkin').append(control('Listeden çıkar',()=>{
      if(confirm(v.label+' yeni bildirimlere kapatılsın mı? Önce bekleyen bildirimleri kontrol edin.'))void save({op:'retire_vehicle',id:v.id});
    },'danger'));
    if(tab==='party')for(const c of directory.customers)row(c.label,'Saha listesi');
    if(tab==='site'){
      const open=new Set(s.data.visibleSiteIds);
      const hidden=directory.sites.filter(site=>!open.has(site.id));
      function publish(sites,visible){
        const message=visible?'Müşteri ve şantiye adları tüm ekip üyelerine gösterilecek. Devam edilsin mi?':
          'Şantiye personelin yeni iş listesinden kaldırılsın mı? Eski bildirimler korunur.';
        if(!busy&&confirm(message))void save({op:'site_visibility',visible,ids:sites.map(site=>site.id)});
      }
      if(hidden.length>1&&hidden.length<=500){
        detail.append(control('Tümünü personele aç ('+hidden.length+')',()=>publish(hidden,true),'primary'));
      }
      for(const v of directory.sites){
        const visible=open.has(v.id);
        row(v.name,directory.customers.find(c=>c.id===v.party)?.label).append(
          control(visible?'Personelden gizle':'Personele aç',()=>publish([v],!visible)));
      }
    }
    if(tab==='assign')for(const t of tasks.filter(t=>t.ends>=today))row(t.worker+' · '+t.site,t.starts.split('-').reverse().join('.')+' · '+t.activity);
    dialog.scrollTop=0;
  }
  draw();dialog.oncancel=closeTeam;dialog.showModal();
}
