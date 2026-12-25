// UBL-TR test profiles. Explicit selection only. Never infer applicability from job names.
const labels=['Yapım','Etüt ve danışmanlık','Bakım onarım','Yemek','Organizasyon',
  'İşgücü temini','Güvenlik','Yapı denetimi','Fason tekstil','Turizm aracılığı',
  'Spor yayın hakkı','Temizlik','Bahçe bakımı','Servis taşımacılığı','Basım',
  'Diğer hizmet','Hurda külçesi','Metal külçe','Metal ürünleri','Hurda teslimi',
  'Atık hammaddesi','Pamuk ve deri','Orman ürünü','Yük taşıma','Reklam','Diğer teslim','Demir çelik'];
const parts=[4,9,7,5,5,9,9,9,7,9,9,9,9,5,7,5,7,7,7,7,9,9,5,2,3,2,5];
const full=labels.filter((_,i)=>![15,25].includes(i));
export const rates=Object.freeze(Object.fromEntries([...labels.map((name,i)=>[601+i,Object.freeze({name,n:parts[i]})]),
 ...full.map((name,i)=>[801+i,Object.freeze({name,n:10})])]));
export function profile(kind) {
 const code=kind==='EFT'||kind==='EAT'?'624':/^(EF|EA)[68]\d\d$/.test(kind)?kind.slice(2):null;
 if(code && Object.hasOwn(rates,code))return {code,...rates[code]};
 return null;
}
