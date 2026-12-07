import {validDate} from './driver-delivery.js';
// One read-only field contract for readiness, questions and draft controls. No Save authority.
export const FIELD_STATE=Object.freeze({CERTAIN:'KESIN',INFERRED:'CIKARIM',UNKNOWN:'BILINMIYOR',CONFLICT:'CELISKI',REVIEW:'DOGRULAMA_GEREKLI',OPTIONAL:'ISTEGE_BAGLI'});
export const CONFIDENCE_REQUIRED=Object.freeze({work:['date','customer_id','vehicle_id','work_type','quantity','unit'],expense:['date','amount','category'],fuel:['date','vehicle_id','liters','source'],tank:['date','liters'],collection:['date','customer_id','amount','method'],personnel:['date','personnel_id','event_type'],maintenance:['date','vehicle_id','description']});
const positive=new Set(['quantity','unit_price','amount','liters','total','cost']);
export const fieldPresent=(field,value)=>field==='date'?!!validDate(value):positive.has(field)?value!==null&&value!==''&&Number.isFinite(Number(value))&&Number(value)>0:value!=null&&String(value).trim()!=='';
export function validationFields(row,kind){
 const fields=[...(CONFIDENCE_REQUIRED[kind]||[])];
 if(kind==='fuel'&&row.source==='Müşteri Verdi')fields.push('customer_id');
 if(kind==='collection'&&row.method==='Havale')fields.push('bank_account_id');
 if(kind==='expense'&&row.payment_method==='Personel Ödedi')fields.push('paid_by');
 if(['expense','maintenance','tank'].includes(kind)&&row.credit)fields.push('supplier_id');
 if(kind==='maintenance'&&row.credit)fields.push('cost');
 return fields;
}
export function validateField(row,field,{required=false}={}){
 const proof=row.fieldConfidence?.[field],value=proof?.value??row[field];
 if(proof?.conflict||field==='date'&&(row.calendarConflict||row.dateConflict))return {state:FIELD_STATE.CONFLICT,value,required,reason:proof?.reason||'Tarih çelişkisi'};
 if(proof?.rejected||field==='date'&&row.dateUnsure||field==='customer_id'&&(row.customerGuess||row.ambiguous)||field==='vehicle_id'&&row.vehicleGuess)return {state:FIELD_STATE.REVIEW,value,required,reason:proof?.reason||'Kullanıcı doğrulaması gerekli'};
 if(proof?.level===FIELD_STATE.UNKNOWN||!fieldPresent(field,value))return {state:required||row[field]!=null&&row[field]!==''?FIELD_STATE.UNKNOWN:FIELD_STATE.OPTIONAL,value,required,reason:proof?.reason||'Bilgi yok'};
 return {state:proof?.level===FIELD_STATE.INFERRED?FIELD_STATE.INFERRED:FIELD_STATE.CERTAIN,value,required,reason:proof?.reason||'Taslak alanı'};
}
export function validationResult(row,kind){
 const required=validationFields(row,kind),keys=new Set([...required,...Object.keys(row.fieldConfidence||{})]);
 return Object.fromEntries([...keys].map(k=>[k,validateField(row,k,{required:required.includes(k)})]));
}
export function confidenceQuestionFields(row,fields,raw={}){
 const result=new Set(fields),states=validationResult(row.r||{},row.kind);
 for(const [field,state]of Object.entries(states)){
  const name=Object.keys(raw).find(k=>raw[k]===field)||field;
  if([FIELD_STATE.UNKNOWN,FIELD_STATE.CONFLICT,FIELD_STATE.REVIEW].includes(state.state)&&(result.has(name)||row.fields?.[name]!=null&&row.fields[name]!==''))result.add(name);
 }
 return result;
}
