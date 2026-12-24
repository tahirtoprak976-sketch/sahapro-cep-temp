// Invented acceptance scenarios. Never loads the owner corpus or business records.
// Test-only catalogue labels used by existing regression cases are retained as aliases.
const people = [
  {id:'P1',name:'Sinan Abi'}, {id:'P2',name:'Kadir Yılmaz'}, {id:'P3',name:'Nazım Abi'},
  {id:'P4',name:'Ruvanter'}, {id:'P5',name:'Maveldor'},
  {id:'P6',name:'Zorvalen'}, {id:'P7',name:'Nerfalon'}, {id:'P8',name:'Pervantor'}
];
const vehicles = [
  {id:'V1',name:'Manitou',type:'Manitou',assignee:'P1'},
  {id:'V2',name:'TEST Kamyon Alfa',type:'Kamyon',plate:'34FZ2491',assignee:'P2'},
  {id:'V3',name:'U36',type:'Mini Kato',assignee:'P3'},
  {id:'V4',name:'TEST Kamyon Beta',type:'Kamyon',assignee:'P4'},
  {id:'V5',name:'TEST Kamyon Gama',type:'Kamyon',assignee:'P5'},
  {id:'V6',name:'TEST Kamyon Delta',type:'Kamyon',assignee:'P6'},
  {id:'V7',name:'TEST Ekskavatör',type:'Kato',assignee:'P7'},
  {id:'V8',name:'TEST Yedek Kamyon',type:'Kamyon'}
];
const customers = [
  {id:'C1',name:'Lena'}, {id:'C2',name:'Cerrahpaşa',aliases:['Cerrahpaşadan']},
  {id:'C3',name:'Zefirproje'}, {id:'C4',name:'Meridyenproje'},
  ...Array.from({length:9},(_,i)=>({id:'C'+(i+5),name:'Örnek Kurum '+(i+5)}))
];
export const records = {
  pseudonyms_extra:[], personnel_aliases:[],
  sites:[
    {id:'S1',customer_id:'C1',name:'Lale yokuşu 12',deal:{basis:'Sefer',price:1234,kdv_rate:20,kdv_included:false,start_date:'2026-01-01',status:'Açık'}},
    {id:'S2',customer_id:'C2',name:'TEST Şantiye Zeta'}
  ],
  settings:{yardIsOwn:true,bossPersonnelId:'P8',sundayPersonnelNote:true}
};
const fixture = {personnel:people,vehicles,customers,personnel_notes:{},quarries:[{id:'Q1',name:'TEST Ocak Kappa'}],dump_sites:[{id:'DEST',name:'Bolluca',aliases:['bolluca döküm']}],own_yard:{name:'TEST Depo',aliases:['depo','depoya','depodan'],tank_stock_l:5000}};
const work=(quantity,customer,vehicle,personnel,extra={})=>({kind:'work',quantity,customer,vehicle,personnel,...extra});
const fuel=(liters,vehicle,extra={})=>({kind:'fuel',liters,vehicle,...extra});
const cases=[];
function add(id,p,message,expected,time='18:'+String(cases.length).padStart(2,'0')){
  cases.push({id,header:'[04/11/2026 '+time+'] '+people.find(x=>x.id===p).name,message,expected});
}
add('r01','P1','Manitou Lena 2 saat cam verildi',[work(2,'C1','V1','P1')],'23:35');
add('r02','P2','34FZ2491 Cerrahpaşadan 2 sefer hafriyat 1 tanesi depoya 1 tanesi bolluca döküm',[work(1,'C2','V2','P2',{dump:'Depo'}),work(1,'C2','V2','P2',{dump:'DEST'})]);
add('r03','P3','73tonluk makine Lena 2 saat çalışma',[work(2,'C1',null,'P3',{checked:false})]);
add('r04','P4','TEST Kamyon Beta Zefirproje 2 sefer hafriyat depoya\n10 lt mazot alındı depodan',[work(2,'C3','V4','P4'),fuel(10,'V4')]);
add('r05','P2','34FZ2491 Cerrahpaşadan 2 sefer hafriyat 1 tanesi depoya 1 tanesi bolluca döküm\n34FZ2491 Zefirproje 1 sefer moloz',[work(1,'C2','V2','P2',{dump:'Depo'}),work(1,'C2','V2','P2',{dump:'DEST'}),work(1,'C3','V2','P2')]);
add('r06','P5','TEST Kamyon Gama Meridyenproje 2 sefer hafriyat 1 tanesi depoya 1 tanesi bolluca döküm',[work(1,'C4','V5','P5',{dump:'Depo'}),work(1,'C4','V5','P5',{dump:'DEST'})]);
add('r07','P6','TEST Kamyon Delta Zefirproje 1 sefer moloz\nTEST Kamyon Delta Meridyenproje 2 sefer hafriyat',[work(1,'C3','V6','P6'),work(2,'C4','V6','P6')]);
add('r08','P7','31.02.2026 TEST Ekskavatör 22 lt mazot alındı depodan',[fuel(22,'V7',{checked:false})]);
add('r09','P4','TEST Kamyon Beta Belirsiz Bölge 1 sefer hafriyat',[work(1,null,'V4','P4',{checked:false})]);
add('r10','P3','U36 Lale yokuşu 12 2 saat çalışma\nU36 Lale yokuşu 12 hafriyat yükleme yapıldı',[work(2,'C1','V3','P3'),work(null,'C1','V3','P3',{checked:false})]);
add('r11','P7','TEST Ekskavatör Zefirproje 3 saat çalışma',[work(3,'C3','V7','P7')]);
add('r12','P5','TEST Kamyon Gama Zefirproje 2 sefer hafriyat 1 tanesi depoya 1 tanesi bolluca döküm\n40 lt mazot alındı depodan',[work(1,'C3','V5','P5',{dump:'Depo'}),work(1,'C3','V5','P5',{dump:'DEST'}),fuel(40,'V5')]);
add('r13','P6','TEST Kamyon Delta Meridyenproje 2 sefer hafriyat 1 tanesi depoya 1 tanesi bolluca döküm',[work(1,'C4','V6','P6',{dump:'Depo'}),work(1,'C4','V6','P6',{dump:'DEST'})]);
add('r14','P2','34FZ2491 Cerrahpaşadan 2 sefer hafriyat 1 tanesi depoya 1 tanesi bolluca döküm\n34FZ2491 Meridyenproje 2 sefer moloz',[work(1,'C2','V2','P2',{dump:'Depo'}),work(1,'C2','V2','P2',{dump:'DEST'}),work(2,'C4','V2','P2')]);
add('r15','P1','Manitou Lena 4 saat cam verildi\n15 lt mazot alındı depodan',[work(4,'C1','V1','P1'),fuel(15,'V1')]);
add('r16','P4','TEST Kamyon Beta Zefirproje 1 sefer moloz depoya\nTEST Kamyon Beta Belirsiz Saha 2 sefer hafriyat\nTEST Kamyon Beta Meridyenproje 3 sefer hafriyat depoya',[work(1,'C3','V4','P4'),work(2,null,'V4','P4',{checked:false}),work(3,'C4','V4','P4')]);
add('r17','P5','TEST Kamyon Gama Meridyenproje 4 sefer hafriyat 2 tanesi depoya 2 tanesi bolluca döküm\n04.11.2026',[work(2,'C4','V5','P5',{dump:'Depo'}),work(2,'C4','V5','P5',{dump:'DEST'})]);
add('r18','P6','TEST Kamyon Delta Zefirproje 4 sefer moloz\n04.11.2026',[work(4,'C3','V6','P6')]);
add('r19','P3','U36 Lale yokuşu 12 2 saat çalışma\n1tonluk makine 3lt mazot alındı şantiyeden\n1tonluk makine Belirsiz Bölge 1 saat çalışma',[work(2,'C1','V3','P3'),work(1,null,null,'P3',{checked:false}),fuel(3,null,{checked:false})]);
add('r20','P7','TEST Ekskavatör Meridyenproje 2 saat çalışma\n04.11.2026',[work(2,'C4','V7','P7')]);
const batch={id:'r00_tumu',message:cases.map(c=>c.header+': '+c.message).join('\n')};
export const source={fixture,cases:[...cases,batch],today_for_test:'2026-11-04',business_rules:[
  'Açık miktar','Açık tarih','Bilinmeyen araç','Bilinmeyen müşteri','Mükerrer denetimi',
  'Depo yakıtı','Şantiye bağlamı','Sefer dağılımı','Sözleşme kapsamı','Fiyat uydurma yasağı','Kullanıcı onayı'
]};
const emptyResponse=()=>({works:[],fuel:[]});
export const recordings={meta:{origin:'synthetic empty provider proposals',realGemini:false,oracleUsed:false},responses:Object.fromEntries(source.cases.map(c=>[c.id,emptyResponse()]))};
export const photoCases=[
  {id:'photo-valid',header:'[04/11/2026 18:00] Sinan Abi',message:'Manitou depodan 3 litre mazot aldı',photoTexts:['04.11.2026 3 litre mazot'],expected:[fuel(3,'V1')],recordedResponse:{works:[],fuel:[{date:'2026-11-04',vehicle_id:'TEST_REAL_VEHICLE_V1',liters:3,source:'Depo Tankı',photo:0,quote:'Manitou depodan 3 litre mazot aldı'}],photo_texts:['04.11.2026 3 litre mazot']}}
];
