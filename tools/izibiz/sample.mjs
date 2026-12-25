import {sample,prepare} from '../../js/izibiz-test.js';
console.log(JSON.stringify(prepare(sample(process.argv[2]),'test-'+process.argv[2])));
