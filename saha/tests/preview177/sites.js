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
  const search=$('action').elements.customerSearch;
  search.oninput=$('newCustomer').onclick=null;
  search.value='';
  mode.value='';
  for(const field of [party,place,workCustomer,workSite])field.setCustomValidity('');
  for(const id of ['siteHelp','decisionHelp','siteReason'])$(id).textContent='';
  $('noSite').hidden=$('siteHelp').hidden=true;
}
// Accent folding narrows the list, never determines the selected customer.
const searchKey=value=>key(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('ı','i');
export function setupProposal(sites,customers,retry){
  const {workCustomer,customerSearch,workSite,party,place}=$('action').elements;
  const original={customer:party.value,site:place.value};
  const catalog=[...sites,...customers.map(c=>({...c,sites:[]}))].sort((a,b)=>a.label.localeCompare(b.label,'tr'));
  const byLabel=new Map(catalog.map(c=>[c.label,c]));
  const selected=()=>byLabel.get(workCustomer.value);
  const matches=name=>catalog.filter(c=>[c.label,c.name].some(v=>key(v)===key(name)));
  const add=$('newCustomer');
  let manual=false;
  function validate(){
    const c=selected();
    const duplicate=manual&&matches(party.value).length;
    const known=c&&workSite.value==='new'&&c.sites.some(x=>key(x)===key(place.value));
    const warning=duplicate?'Bu müşteri listede var. Kayıtlı müşterilerden seç.':
      known?'Bu şantiye kayıtlı. Listeden seç.':'';
    party.setCustomValidity(duplicate?warning:'');
    place.setCustomValidity(known?warning:'');
    const help=warning||(manual?'Yeni müşteri önerisini yönetici inceleyecek.':
      c&&!c.sites.length?'Paylaşılan şantiye yok. Çalıştığın yerin adını yaz.':
      c&&workSite.value==='new'?'Yeni şantiye yöneticinin incelemesine gidecek.':'');
    $('siteHelp').textContent=help;
    $('siteHelp').hidden=!help;
    return !warning;
  }
  function siteChanged(){
    const c=selected();
    show(place,manual||!!c&&(!c.sites.length||workSite.value==='new'));
    place.value='';
    validate();
  }
  function customerChanged(){
    const c=selected();
    show(workSite,!!c?.sites.length);
    party.value='';
    workSite.replaceChildren(new Option('Şantiye seç',''));
    if(c?.sites.length){
      c.sites.forEach((site,i)=>workSite.add(new Option(site,String(i))));
      workSite.add(new Option('Listede yok · yeni şantiye öner','new'));
    }
    siteChanged();
  }
  function filter(){
    const query=searchKey(customerSearch.value);
    const rows=catalog.filter(c=>[c.label,c.name].some(v=>searchKey(v).includes(query)));
    workCustomer.replaceChildren(new Option(rows.length?'Müşteri seç ('+rows.length+')':'Eşleşme yok',''));
    for(const c of rows)workCustomer.add(new Option(c.label,c.label));
    customerChanged();
  }
  function setManual(active){
    manual=active;
    show(customerSearch,!manual);
    show(workCustomer,!manual);
    show(party,manual);
    add.hidden=!catalog.length;
    add.textContent=manual?'Kayıtlı müşterilerden seç':'+ Yeni müşteri bildir';
    customerSearch.value='';
    filter();
  }
  add.onclick=()=>{
    setManual(!manual);
    (manual?party:customerSearch).focus();
  };
  customerSearch.oninput=filter;
  workCustomer.onchange=customerChanged;
  workSite.onchange=siteChanged;
  party.oninput=place.oninput=validate;
  // Never recast a withdrawn site or customer as a new one on a failed send.
  const previous=byLabel.get(original.customer);
  setManual(!catalog.length||!!original.customer&&!previous&&!retry);
  if(previous){
    workCustomer.value=previous.label;
    customerChanged();
    if(previous.sites.length){
      const i=previous.sites.indexOf(original.site);
      workSite.value=i<0?(retry?'':'new'):String(i);
      siteChanged();
    }
  }else if(!retry)party.value=original.customer;
  if(!place.disabled&&!retry)place.value=original.site;
  validate();
  return ()=>{
    const c=selected();
    if(!validate()||(!manual&&!c)||(c?.sites.length&&!workSite.value))return null;
    const listed=c?.sites.length&&workSite.value!=='new';
    return {customer:manual?party.value.trim():c.label,
      site:listed?c.sites[Number(workSite.value)]:place.value.trim(),
      siteMode:manual?'new_customer':listed?'listed':c.sites.length?'new_site':'location'};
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
