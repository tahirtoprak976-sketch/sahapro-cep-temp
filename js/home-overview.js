import {addDays,isActive} from './core.js';
export function homeScope(query={},today){
 const period=['today','week','month'].includes(query.period)?query.period:'today';
 return {period,from:period==='week'?addDays(today,-6):period==='month'?today.slice(0,7)+'-01':today,to:today,label:{today:'Bugün',week:'Son 7 gün',month:'Bu ay'}[period]};
}
export function homePriorities(decisions,board){
 const combined=[...board.items.map(i=>({title:i.text,why:i.sub||'',href:i.href,urgent:i.kind==='alert'})),...decisions.tasks.map(t=>({...t,urgent:false}))];
 const seen=new Set();return combined.filter(x=>{const key=(x.href||x.title).split('?')[0];if(seen.has(key))return false;seen.add(key);return true});
}
