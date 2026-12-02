import {esc,fmtTL} from './ui.js';
export function financeResultText(cur){
 if(cur.fuelPending)return 'Hesaplanamadı — yakıt mutabakat bekliyor';
 if(cur.dumpUnknown||cur.dumpUnverified)return 'Hesaplanamadı — döküm maliyeti eksik';
 if(cur.financialReview)return 'Hesaplanamadı — hakediş kaynağı kontrol bekliyor';
 if(cur.quality?.reasons.length)return 'Hesaplanamadı — fiyat veya maliyet eksik';
 if(cur.quality?.vatUnknown.length)return 'Hesaplanamadı — KDV temeli eksik';
 if(cur.costIncomplete)return 'Hesaplanamadı — fiyat veya maliyet eksik';
 return cur.quality?.netResult==null?'Hesaplanamadı':fmtTL(cur.quality.netResult)+' ₺';
}
export function financeQualityHTML(cur){
 const q=cur.quality;if(!q)return '';
 const row=(label,value)=>`<div class="row between"><span>${label}</span><b>${fmtTL(value)} ₺</b></div>`;
 return `<section class="finance-net-details" data-finance-quality><h3>Maliyet ve veri kontrolü</h3>${row('Kayıtlı maliyet · tahmin hariç',Math.round((cur.cost-cur.dumpEstimated)*100)/100)}${row('Kalan döküm tahmini',cur.dumpEstimated)}<p class="finance-caption">Bilinmeyen kalemler bu toplamlara dahil değildir; maliyet ile kasadan çıkan para farklıdır.</p>${q.reasons.map(r=>`<a class="finance-task" href="${esc(r.href)}"><span><b>${r.count} ${esc(r.label)}</b><em>Kaynakları incele →</em></span></a>`).join('')}${q.vatUnknown.length?`<p class="notice warn">${q.vatUnknown.length} kaydın KDV temeli doğrulanmadı. Net sonuç hesaplanmadı; kayıtlı tutarlar korunuyor.</p>`:''}<details><summary>KDV ayrımını gör</summary><p class="small">Yalnız KDV bilgisi açık kalemler. Eksik varsa bunlar ara toplamdır; mali beyannamedeki indirilebilir KDV anlamına gelmez.</p>${row('KDV hariç iş · bilinen',q.workNet)}${row('İş KDV’si · bilinen',q.workTax)}${row('KDV dahil iş · bilinen',q.workGross)}${row('KDV hariç maliyet · bilinen',q.costNet)}${row('Maliyet KDV’si · bilinen',q.costTax)}${row('KDV dahil maliyet · bilinen',q.costGross)}</details></section>`;
}
