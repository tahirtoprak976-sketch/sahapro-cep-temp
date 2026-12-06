import {customerFuelStatement,fuelLitersText} from './customer-fuel-statement.js';
import {confirmDialog} from './ui.js';
// Manual native forms remain available without a fictitious transport row.
export async function confirmCustomerFuelReceipt(db,customerId,liters){
 const s=customerFuelStatement(await db.dumpAll(),customerId);
 if(s.current_balance_l===null||s.quality_issues.length)throw Error('Müşteri litre hesabı doğrulanamadı; kaynakları inceleyin');
 const after=Math.round((s.current_balance_l-Number(liters))*1000)/1000;
 return confirmDialog('Müşteriden gerçek mazot teslimatı',`Güncel alacak ${fuelLitersText(s.current_balance_l)}. Teslimat ${fuelLitersText(Number(liters))}. Sonraki bakiye ${fuelLitersText(after)}.${after<0?' Fazla alınan mazot: '+fuelLitersText(-after)+'. Bu fark gizlenmeyecek.':''} Araç/depo yönünü ve gerçek teslimatı kontrol edin. Yeni nakliye veya TL tahsilat oluşmaz.`,'Teslimatı onayla',false);
}
