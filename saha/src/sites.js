// Only short labels shared with Ekip. Proposals never resolve a SOLO identity.
const $=id=>document.getElementById(id);
const key=value=>value.toLocaleLowerCase('tr-TR').replace(/\s+/g,'');
function show(field,visible){
  field.closest('label').hidden=field.disabled=!visible;
}
export function resetDirectory(){
  const {mode,customerId,siteId,workCustomer,workSite,party,place}=$('action').elements;
  for(const field of [customerId,siteId,workCustomer,workSite]){
    field.replaceChildren();
    field.onchange=null;
  }
  party.oninput=place.oninput=mode.onchange=$('proposeSite').onclick=null;
  mode.value='';
  for(const field of [party,place,workCustomer,workSite])field.setCustomValidity('');
  for(const id of ['siteHelp','decisionHelp','siteReason'])$(id).textContent='';
  $('noSite').hidden=$('siteHelp').hidden=true;
}
export function setupProposal(choices){
  const {workCustomer,workSite,party,place}=$('action').elements;
  const original={customer:party.value,site:place.value};
  const catalog=[...choices].sort((a,b)=>a.label.localeCompare(b.label,'tr'));
  const selected=()=>catalog[workCustomer.selectedIndex-1];
  const matches=name=>catalog.filter(c=>[c.label,c.name].some(v=>key(v)===key(name)));
  workCustomer.add(new Option('Müşteri seç veya aşağıya yaz',''));
  for(const c of catalog)workCustomer.add(new Option(c.label,c.label));
  show(workCustomer,catalog.length>0);
  function validate(){
    const c=selected();
    const duplicate=!c&&matches(party.value).length;
    const known=c&&workSite.value==='new'&&c.sites.some(x=>key(x)===key(place.value));
    const warning=duplicate?'Bu müşterinin şantiyesi var. Üstteki listeden müşteriyi seç.':
      known?'Bu şantiye kayıtlı. Listeden seç.':'';
    party.setCustomValidity(duplicate?warning:'');
    place.setCustomValidity(known?warning:'');
    const help=warning||(c&&workSite.value==='new'?'Yeni şantiye yöneticinin incelemesine gidecek.':'');
    $('siteHelp').textContent=help;
    $('siteHelp').hidden=!help;
    return !warning;
  }
  function siteChanged(){
    show(place,!selected()||workSite.value==='new');
    place.value='';
    validate();
  }
  function customerChanged(){
    const c=selected();
    show(party,!c);
    show(workSite,!!c);
    party.value='';
    workSite.replaceChildren(new Option('Şantiye seç',''));
    if(c){
      c.sites.forEach((site,i)=>workSite.add(new Option(site,String(i))));
      workSite.add(new Option('Listede yok · yeni şantiye öner','new'));
    }
    siteChanged();
  }
  workCustomer.onchange=customerChanged;
  workSite.onchange=siteChanged;
  party.oninput=place.oninput=validate;
  const previous=matches(original.customer);
  if(previous.length===1)workCustomer.value=previous[0].label;
  customerChanged();
  if(selected()){
    const i=selected().sites.indexOf(original.site);
    workSite.value=i<0?'new':String(i);
    siteChanged();
  }else party.value=original.customer;
  if(!place.disabled)place.value=original.site;
  validate();
  return ()=>{
    const c=selected();
    if(!validate()||(c&&!workSite.value))return null;
    const listed=c&&workSite.value!=='new';
    return {customer:c?c.label:party.value.trim(),
      site:listed?c.sites[Number(workSite.value)]:place.value.trim(),
      siteMode:listed?'listed':c?'new_site':'manual'};
  };
}
export function setupDirectory(directory,proposal){
  const {mode,customerId,siteId}=$('action').elements;
  const empty=!directory.customers.length;
  customerId.add(new Option('Müşteri seç',''));
  for(const c of directory.customers)customerId.add(new Option(c.label,c.id));
  function refresh(){
    const link=mode.value==='existing', useCustomer=link||mode.value==='new_site';
    const sites=directory.sites.filter(x=>x.party===customerId.value);
    const missing=useCustomer&&empty||link&&!!customerId.value&&!sites.length;
    show(customerId,useCustomer&&!empty);
    show(siteId,link&&sites.length>0);
    siteId.replaceChildren(new Option('Şantiye seç',''));
    for(const site of sites)siteId.add(new Option(site.name,site.id));
    $('noSite').hidden=!missing;
    $('confirm').disabled=missing;
    $('error').textContent='';
    $('siteReason').textContent=empty?'Ekip’te kayıtlı müşteri yok. SOLO’dan listeleri paylaşabilir veya yeni müşteri önerebilirsiniz.':
      'Bu müşteri için Ekip’te şantiye yok. SOLO’da kayıtlıysa Listeleri paylaş ile şantiyeyi paylaşın ve incelemeyi yeniden açın.';
    $('proposeSite').textContent=empty?'Yeni müşteri ve şantiye öner':'Yeni şantiye öner · '+proposal.site;
    $('decisionHelp').hidden=missing;
    $('decisionHelp').textContent=(mode.value==='new_site'?'Önerilen şantiye · '+proposal.site+'. ':'')+
      'Onay yalnız Ekip’te saklanır. SOLO’da müşteri, şantiye veya borç oluşturulmaz.';
  }
  mode.onchange=customerId.onchange=refresh;
  $('proposeSite').onclick=()=>{
    mode.value=empty?'new_customer':'new_site';
    refresh();
    mode.focus();
  };
  refresh();
}
