import {customerFuelStatement,fuelLitersText} from './customer-fuel-statement.js';
import {confirmDialog} from './ui.js';
// Manual native forms remain available without a fictitious transport row.
export async function confirmCustomerFuelReceipt(db,customerId,liters,date){
 if(!Number.isFinite(Number(liters))||Number(liters)<=0)throw Error('Geçerli teslimat litresi girin');
 const data=await db.dumpAll(),s=customerFuelStatement(data,customerId);
 const sameDay=[...(data.fuel_records||[]).filter(r=>r.fuel_source==='Müşteri Verdi'),...(data.fuel_tank_movements||[]).filter(r=>r.move_type==='GİRİŞ')].filter(r=>!r.deleted_at&&r.customer_id===customerId&&r.date===date);
 const similar=sameDay.some(r=>Number(r.liters)===Number(liters))||sameDay.length&&sameDay.reduce((n,r)=>n+Number(r.liters),0)===Number(liters);
 if(s.current_balance_l===null||s.quality_issues.length)throw Error('Müşteri litre hesabı doğrulanamadı; kaynakları inceleyin');
 const after=Math.round((s.current_balance_l-Number(liters))*1000)/1000;
 return confirmDialog('Müşteriden gerçek mazot teslimatı',`Güncel alacak ${fuelLitersText(s.current_balance_l)}. Teslimat ${fuelLitersText(Number(liters))}. Sonraki bakiye ${fuelLitersText(after)}.${after<0?' Fazla alınan mazot: '+fuelLitersText(-after)+'. Bu fark gizlenmeyecek.':''} ${similar?' Aynı gün benzer teslimat var; aynı belge/mesajı yeniden kaydetmediğinizi ayrıca inceleyin. Otomatik birleştirme yapılmaz. ':''}Araç/depo yönünü ve gerçek teslimatı kontrol edin. Yeni nakliye veya TL tahsilat oluşmaz.`,'Teslimatı onayla',false);
}
