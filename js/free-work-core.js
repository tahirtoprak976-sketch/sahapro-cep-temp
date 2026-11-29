// An explicitly free service has no separate charge. Its reported time remains real work.
export const FREE_WORK='Bedelsiz';
export function freeWorkSnapshot(){return {unit_price:0,amount:0,total:0,kdv:null,kdv_rate:null,kdv_included:false,price_source:FREE_WORK,locked:true,snapshot_at:new Date().toISOString()};}
export function isFreeWork(w){const p=w?.price_snapshot;return w?.no_charge===true&&Number(w.quantity)>0&&p?.price_source===FREE_WORK&&p.unit_price===0&&p.amount===0&&p.total===0&&p.kdv===null&&p.kdv_rate===null&&p.locked===true;}
