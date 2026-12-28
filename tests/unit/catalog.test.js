import {test} from 'node:test'
import assert from 'node:assert/strict'
import {trial,current,target} from '../integration/probe.js'
import {literal,quote} from '../../src/dialects/sqlserver/catalog.js'
test('strict typed predicates, no replay, standalone verification',()=>{
  const {migration,preflight,verify}=trial("INSERT INTO Logs VALUES ('payload');"+current,target)
  assert.doesNotMatch(migration,/payload|\bGO\b|\bUSE\b/)
  for(const t of ['c.is_identity','c.is_computed','c.max_length=100','c.max_length=200','c.max_length=80','c.collation_name','c.is_nullable','ROLLBACK','sp_getapplock','XACT_ABORT','THROW'])assert.ok(migration.includes(t),t)
  assert.doesNotMatch(preflight+verify,/ALTER TABLE|CREATE TABLE|DROP TABLE/)
  assert.equal(literal("O'Brien"),"N'O''Brien'")
  assert.equal(quote('a]b'),'[a]]b]')
})
test('unsafe, destructive and unconfirmed recipes fail closed',()=>{
  for(const options of [{maintenance:false},{database:"a'b"},{completeColumns:false},{names:'ascii-ci'},{strictOrder:true}])assert.equal(trial(current,target,options),null)
  assert.equal(trial(target,current),null)
  assert.equal(trial(current,target+'CREATE INDEX ix ON A(id)'),null)
})
import {compare} from '../../src/index.js'
import {settings} from '../integration/probe.js'
test('public API emits only positively selected live recipe',()=>{
  const r=compare(current,target,settings)
  assert.equal(r.blocked,false)
  assert.equal(r.migration,trial().migration)
  for(const o of [{selected:[]},{confirmDatabase:false},{version:2025},{names:'ascii-ci'},{collation:'other'}])
    assert.equal(compare(current,target,{...settings,...o}).migration,'')
  for(const b of [target+' EXEC x',target+' CREATE INDEX ix ON A(id)',target.replace('200','50')])
    assert.equal(compare(current,b,settings).migration,'')
})
