// Request-local diagnostics only: no source text, key, URL, record ID or persisted log.
export function requestMetrics(){
 const started=Date.now(),entries=[];let rounds=0;
 return {
  round(){rounds++;},
  start(model,promptChars,phase='reading'){const item={model,phase,status:0,promptChars,elapsedMs:0};entries.push(item);const at=Date.now();return status=>{item.status=Number(status)||0;item.elapsedMs=Date.now()-at;};},
  snapshot(){return {requests:entries.length,failed:entries.filter(e=>e.status<200||e.status>=300).length,rounds,elapsedMs:Date.now()-started,entries:entries.map(e=>({...e}))};}
 };
}
export function requestUsageText(report,daily={}){
 const used=Object.values(daily).reduce((a,b)=>a+(Number(b)||0),0);
 return `Son komut: ${report.requests} API isteği · ${report.failed} başarısız · ${report.rounds} araç turu · ${report.entries.filter(e=>e.phase==='review').length} ek inceleme · ${report.entries.filter(e=>e.phase==='receipt').length} fiş tekrar isteği. Bugün bu telefonda: ${used} istek. Bu sayaç Google'ın kalan kotası değildir.`;
}
