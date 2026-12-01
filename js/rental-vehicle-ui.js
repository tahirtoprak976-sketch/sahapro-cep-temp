import {sheet,sheetClose,qs,fText,fSelect,collectForm,toast} from './ui.js';
import {rentalOwnerPatch} from './rental-core.js';
export function rentalVehicleFields(owners,name=''){
 return new Promise(resolve=>{
  const sh=sheet(`<h3>Araç / makine ekle</h3>${fText('Ad / plaka','name',name)}${fSelect('Mülkiyet','ownership',[{v:'Özmal',t:'Özmal'},{v:'Taşeron',t:'Kiralık / Taşeron'}],'Özmal',{empty:false})}${fSelect('Araç sahibi / kiralayan','contractor_id',owners.filter(x=>!x.deleted_at&&x.active!==false).map(x=>({v:x.id,t:x.name})))}<p class="small">Kiralık araç sahibini önce Taşeronlar bölümünden ekleyebilirsiniz. Fiyatı işten sonra girebilirsiniz.</p><button class="btn primary" data-rental-ok>Kaydet</button><button class="btn" data-rental-cancel>Vazgeç</button>`,{modal:true});
  qs('[data-rental-cancel]',sh).onclick=()=>{sheetClose();resolve(null)};
  qs('[data-rental-ok]',sh).onclick=()=>{try{const f=collectForm(sh);if(!f.name?.trim())throw Error('Araç adı / plaka girin');const patch=rentalOwnerPatch(f.ownership,f.contractor_id,owners);sheetClose();resolve({name:f.name.trim(),type:'Araç/Makine',active:true,...patch});}catch(e){toast(e.message,'err')}};
 });
}
