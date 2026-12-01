import {transaction} from './enterprise-db.js';
import {stableStringify} from './core.js';
import {bulkPricePreview,selectedBulkPrices} from './bulk-pricing-core.js';
export async function applyBulkPrices(command){
 const input=structuredClone(command);
 if(!input.key||typeof input.signature!=='string')throw Error('İşlem kimliği ve fiyat önizlemesi gerekli.');
 return transaction(['work_records','customers','sites','vehicles','price_book','hakedis','meta'],(d,t)=>{
  const key='bulk_price:'+input.key,request=stableStringify(input),prior=d.meta.find(r=>r.key===key)?.value;
  if(prior){if(prior.request!==request)throw Object.assign(Error('Aynı işlem kimliği farklı fiyat kapsamıyla kullanıldı.'),{code:'OP_CONFLICT'});if(prior.after.some(old=>stableStringify(d.work_records.find(w=>w.id===old.id))!==stableStringify(old)))throw Error('Önceki işlem değişmiş; güncel işleri yeniden inceleyin.');return {...prior.result,existing:true};}
  const preview=bulkPricePreview(d,input.scope);
  if(preview.signature!==input.signature)throw Error('Kayıtlar veya tarifeler önizlemeden sonra değişti. Hiçbir fiyat yazılmadı; önizlemeyi yenileyin.');
  const selection=selectedBulkPrices(preview,input.ids),after=selection.rows.map(r=>({...r.work,price_snapshot:r.snapshot,updated_at:new Date(Math.max(Date.now(),(Date.parse(r.work.updated_at)||0)+1)).toISOString()}));
  const result={count:selection.count,amount:selection.amount,ids:input.ids};
  for(const row of after)t.put('work_records',row);
  t.put('meta',{key,value:{request,result,after}});return result;
 });
}
