// Only test inputs are generated. Existing files are never overwritten.
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {source,records,photoCases,recordings} from '../../tests/assistant-gold/synthetic-messages/corpus.mjs';

const data={'source.json':source,'records.json':records,'photo-cases.json':photoCases,'recorded-v3.10.00.json':recordings};
export const syntheticQAInputs=Object.fromEntries([
  ...Object.entries(data).map(([name,value])=>['tests/assistant-gold/real-messages/'+name,JSON.stringify(value,null,2)+'\n']),
  ...['source.json','records.json'].map(name=>['app/tests/assistant-gold/real-messages/'+name,JSON.stringify(data[name],null,2)+'\n'])
]);
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const root=resolve(process.argv[2]||'qa-v311-phone');
  for(const [path,contents] of Object.entries(syntheticQAInputs))
    writeFileSync(resolve(root,path),contents,{flag:'wx'});
  writeFileSync(resolve(root,'.synthetic-inputs'), 'SOLO TEST fixtures only\n',{flag:'wx'});
  console.log('Prepared 6 synthetic QA inputs; no existing file overwritten.');
}
