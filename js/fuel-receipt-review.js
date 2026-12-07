import {customerFuelReceiptPreview,fuelLitersText} from './customer-fuel-statement.js';
import {confirmDialog} from './ui.js';
// Manual native forms remain available without a fictitious transport row.
export async function confirmCustomerFuelReceipt(db,customerId,liters,date,details={}){
 if(!Number.isFinite(Number(liters))||Number(liters)<=0)throw Error('Geçerli teslimat litresi girin');
 const fields={...details,customer_id:customerId,liters:Number(liters),date},preview=customerFuelReceiptPreview(await db.dumpAll(),fields),s={current_balance_l:preview.before},after=preview.after,similar=preview.similar;
 const confirmed=await confirmDialog('Müşteriden gerçek mazot teslimatı',`Güncel alacak ${fuelLitersText(s.current_balance_l)}. Teslimat ${fuelLitersText(Number(liters))}. Sonraki bakiye ${fuelLitersText(after)}.${after<0?' Fazla alınan mazot: '+fuelLitersText(-after)+'. Bu fark gizlenmeyecek.':''} ${similar?' Aynı gün benzer teslimat var; aynı belge/mesajı yeniden kaydetmediğinizi ayrıca inceleyin. Otomatik birleştirme yapılmaz. ':''}Araç/depo yönünü ve gerçek teslimatı kontrol edin. Yeni nakliye veya TL tahsilat oluşmaz.`,'Teslimatı onayla',false);
 return confirmed?{signature:preview.signature,excessConfirmed:after<0,duplicateReviewed:!!similar}:null;
}
