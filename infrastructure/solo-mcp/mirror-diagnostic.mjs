// Fixed diagnostic fields only; no token, device ID, record content or raw exceptions.
 export function mirrorDiagnostic(phase,error,at=new Date().toISOString()){
  const phases=['status','snapshot','prepare','revision','begin','records','file','finish','confirm','receipt','local_cursor','disabled'];
  const p=phases.includes(phase)?phase:'unknown';
  const labels={status:'Sunucu durumu',snapshot:'Telefon görüntüsü',prepare:'Kayıt/dosya doğrulama',revision:'Revizyon kontrolü',begin:'Aktarım başlangıcı',records:'Kayıt aktarımı',file:'Dosya aktarımı',finish:'Atomik yayın',confirm:'Güncellik doğrulaması',receipt:'Makbuz kontrolü',local_cursor:'Yerel makbuz',disabled:'Merkez kapalı',unknown:'Bilinmeyen aşama'};
  return {state:'waiting',at,phase:p,message:'Merkezi kopya bekliyor: '+labels[p]+'. Telefon kayıtları korunuyor.'};
 }
