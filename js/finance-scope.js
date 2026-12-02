import {realDate} from './work-explorer.js';
export function financeRange(query={},today,defaultFrom=''){
 const explicit=!!(query.from||query.to),from=query.from||defaultFrom,to=query.to||today;
 const error=(from&&!realDate(from))||!realDate(to)||from&&from>to?'Geçerli başlangıç ve bitiş tarihi seçin.':'';
 return {from,to,explicit,error};
}
export function financeDrilldown(route,{from='',to='',...filters}={}){
 return route+'?'+new URLSearchParams(Object.fromEntries(Object.entries({from,to,...filters}).filter(([,v])=>v!==''&&v!=null)));
}
