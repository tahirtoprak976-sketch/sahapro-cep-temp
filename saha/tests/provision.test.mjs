import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepare} from '../provision.mjs';
import roster from './roster.json' with {type:'json'};

test('Use only explicit fields and existing assigned SOLO IDs',()=>{
  const sample=structuredClone(roster);
  Object.assign(sample.data.personnel[0],{salary:'PRIVATE',phone:'PRIVATE',iban:'PRIVATE'});
  Object.assign(sample.data.customers[0],{iban:'PRIVATE',phone:'PRIVATE',address:'PRIVATE'});
  Object.assign(sample.data.sites[0],{contact:'PRIVATE',deal:{amount:'PRIVATE'}});
  sample.data.sites[0].name="TEST'in Şantiyesi";
  const sql=prepare(sample);
  const unbound=structuredClone(sample);
  unbound.data.vehicles[0].assignee_id='TEST_PERSON_B';
  assert.equal(prepare(unbound),sql);
  const noTasks=prepare({...sample,tasks:[]});
  assert.doesNotMatch(noTasks,/insert into solo_field.assignment/);
  assert.match(noTasks,/TEST Taşeron \(TEST Merkez\)/);
  assert.match(sql,/TEST''in Şantiyesi/);
  assert.doesNotMatch(sql,/PRIVATE|salary|phone|iban|upsert|update|delete/i);
  for(const change of [
    x=>x.data.personnel[0].active=false,
    x=>x.data.vehicles.forEach(v=>v.active=false),
    x=>x.data.sites[1].deleted_at='2026-10-05',
    x=>x.workers[0].uid=x.managerUid,
    x=>x.tasks[0].starts='2026-02-30',
    x=>x.tasks.push({...x.tasks[0],id:crypto.randomUUID()}),
    x=>x.data.personnel.push({...x.data.personnel[0]})
  ]){
    const copy=structuredClone(sample);
    change(copy);
    assert.throws(()=>prepare(copy));
  }
});
