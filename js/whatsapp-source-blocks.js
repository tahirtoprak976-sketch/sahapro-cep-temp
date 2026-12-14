// Draft-only source ranges. IDs describe this input in memory; they are not business IDs.
const calendar=(day,month,year)=>{
 const value=`${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
 const date=new Date(value+'T12:00:00Z');
 return Number.isFinite(+date)&&date.toISOString().slice(0,10)===value?value:null;
};
const hash=text=>{let n=2166136261;for(const c of text)n=Math.imul(n^c.codePointAt(0),16777619);return (n>>>0).toString(36);};
// Chat and browser clipboards can wrap WhatsApp lines in a Markdown quote.
export const whatsappHeaderText=line=>line.replace(/^(?:[\s\u200e\u200f\ufeff>])+/, '');
export function whatsappHeader(line,today){
 line=whatsappHeaderText(line);
 let m=/^\[(\d{1,2})[/.](\d{1,2})(?:[/. ](\d{2,4}))?(?:[, ]+(\d{1,2}:\d{2})(?::\d{2})?)?\]\s*([^:\n]+):\s*(.*)$/u.exec(line);
 if(!m){const x=/^\[?(\d{1,2}:\d{2})[, ]+(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})\]?\s*([^:\n]+):\s*(.*)$/u.exec(line);if(x)m=[x[0],x[2],x[3],x[4],x[1],x[5],x[6]];}
 if(!m)m=/^(\d{1,2})[/.](\d{1,2})(?:[/. ](\d{2,4}))?[, ]+(\d{1,2}:\d{2})(?::\d{2})?\s*[-–]\s*([^:\n]+):\s*(.*)$/u.exec(line);
 if(!m)return null;
 const year=m[3]?(m[3].length===2?'20'+m[3]:m[3]):today.slice(0,4);
 return {sender:m[5].trim(),date:calendar(m[1],m[2],year),inferredYear:!m[3],body:m[6],header:line.slice(0,line.length-m[6].length),canonical:`[${m[1].padStart(2,'0')}/${m[2].padStart(2,'0')}/${year} ${m[4]||'00:00'}] ${m[5].trim()}: ${m[6]}`};
}
export function whatsappSourceBlocks(input,today){
 const text=String(input||''),blocks=[];let block=null,offset=0;
 for(const part of text.matchAll(/[^\n]*(?:\n|$)/g)){
  if(!part[0])continue;
  const raw=part[0].replace(/\r?\n$/,''),line=raw.trimStart(),header=whatsappHeader(line,today);
  if(header){block={...header,raw,lines:[],start:offset,end:offset+raw.length,index:blocks.length+1};blocks.push(block);}
  else if(!block){block={sender:null,date:null,inferredYear:false,body:raw,header:'',canonical:raw,raw,lines:[],start:offset,end:offset+raw.length,index:blocks.length+1};blocks.push(block);}
  else{block.raw+='\n'+raw;block.body+='\n'+raw;block.canonical+='\n'+raw;block.end=offset+raw.length;}
  const body=header?header.body:raw,local=header?raw.length-body.length:0;
  block.lines.push({text:body,original:raw,start:offset+Math.max(0,local),end:offset+raw.length});offset+=part[0].length;
 }
 const inputId=hash(text);
 return blocks.map(b=>({...b,id:`wa:${inputId}:${b.start}:${b.end}`}));
}
