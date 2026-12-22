// An Ekip share is an informational copy, not an import or a proof of delivery.
export const FIELD_SHARE_MARKER='[SAHAPRO-EKIP-BILGI]';
export const FIELD_SHARE_NOTICE='SAHAPRO Ekip bilgilendirmesi tekrar kaydedilemez. Ekip bildirimini Saha Gelen Kutusu’ndan inceleyin. Karma metinleri WhatsApp Grubu toplu işleme ekranından aktarın; diğer mesajlar korunur.';
export function isFieldShare(input){
  return /\[SAHAPRO-EKIP-BILGI\]/i.test(String(input??'').replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g,''));
}
export function assertNotFieldShare(input){
  if(isFieldShare(input))throw Error(FIELD_SHARE_NOTICE);
}
const label=value=>String(value??'').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g,' ').replace(/\s+/g,' ').trim();
export function fieldShareText(report,task){
  if(!report||!/^\d{4}-\d{2}-\d{2}$/.test(report.day)||!/^([\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12})$/i.test(report.id)||
    !Number.isFinite(report.quantity)||report.quantity<=0||!['Sefer','Saat','Yevmiye','Ton','Adet','m³'].includes(report.unit)||
    !['pending','accepted'].includes(report.state))return '';
  const site=report.resolution?.siteLabel||report.proposal?.site||task?.site;
  // A planned task exposes only a site label to employees; never infer the customer from matching names.
  const customer=report.resolution?.customerLabel||report.proposal?.customer;
  const activity=report.proposal?.activity||task?.activity;
  if(![site,activity,report.worker,report.vehicle].every(v=>label(v)))return '';
  return [FIELD_SHARE_MARKER,'MURATOĞLU HAFRİYAT | İş bildirimi',
    'Tarih: '+report.day.split('-').reverse().join('.'),
    'Personel: '+label(report.worker),'Araç: '+label(report.vehicle),
    ...(customer?['Firma: '+label(customer)]:[]),'Şantiye: '+label(site),
    'Yapılan iş: '+label(activity),'Miktar: '+report.quantity.toLocaleString('tr-TR',{maximumFractionDigits:3})+' '+report.unit,
    'Ekip durumu: '+(report.state==='pending'?'Yönetici onayı bekliyor':'Ekip’te onaylandı; SOLO aktarımını yönetici kontrol eder'),
    'Kayıt: EKP-'+report.id,'SAHAPRO Ekip kaynaklıdır — yalnız bilgilendirme, tekrar işlenmez.'].join('\n');
}
