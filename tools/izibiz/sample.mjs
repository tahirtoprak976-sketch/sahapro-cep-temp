import {sample,prepare} from '../../js/izibiz-test.js';
const kind=process.argv[2], source=sample(kind);
const data=prepare(source,'test-'+kind);
data.workIds=source.hakedis[0].items.map(item=>item.work_record_id);
console.log(JSON.stringify(data));
