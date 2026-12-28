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
test('bounded secondary definition guards and blocked options',()=>{
  const base='CREATE TABLE T (a int NOT NULL,b int NULL);'
  for(const add of ['CREATE INDEX IX ON T(a DESC) INCLUDE(b)','ALTER TABLE T ADD CONSTRAINT DF DEFAULT (1) FOR b','ALTER TABLE T ADD CONSTRAINT PK PRIMARY KEY NONCLUSTERED(a)'])
    assert.ok(trial(base,base+add).migration)
  for(const add of ['CREATE INDEX IX ON T(a) WHERE a>0','CREATE INDEX IX ON T(a) WITH(FILLFACTOR=50)','ALTER TABLE T ADD DEFAULT (1) FOR b','ALTER TABLE T ADD CONSTRAINT DF DEFAULT (ABS(-1)) FOR b'])
    assert.equal(trial(base,base+add),null)
})
test('secondary public gate permits tested additions and rejects filtered definitions',()=>{
  const base='CREATE TABLE T (a int NOT NULL,b int NULL);'
  for(const add of ['CREATE INDEX IX ON T(a DESC) INCLUDE(b)','ALTER TABLE T ADD CONSTRAINT DF DEFAULT (1) FOR b','ALTER TABLE T ADD CONSTRAINT PK PRIMARY KEY NONCLUSTERED(a)']){
    const r=compare(base,base+add,settings)
    assert.equal(r.blocked,false)
    assert.match(r.migration,/THROW/)
  }
  assert.equal(compare(base,base+'CREATE INDEX IX ON T(a) WHERE a>0',settings).migration,'')
})
test('reviewed narrowing counts bytes, rejects arbitrary conversions',()=>{
  const base='CREATE TABLE T (a nvarchar(50) NULL);',narrow=base.replace('50','4')
  assert.equal(trial(base,narrow),null)
  assert.match(trial(base,narrow,{convert:true}).preflight,/DATALENGTH\(\[a\]\) > 8/)
  assert.equal(trial(base,narrow.replace('nvarchar','varchar'),{convert:true}),null)
  assert.match(trial('CREATE TABLE T(a bigint NULL)','CREATE TABLE T(a int NULL)',{convert:true}).preflight,/-2147483648/)
})
test('conversion permission only unlocks the verified type pairs',()=>{
  const base='CREATE TABLE T (a nvarchar(50) NULL);'
  for(const type of ['varchar(20)','decimal(10,2)','nvarchar(max)','int']){
    assert.equal(compare(base,base.replace('nvarchar(50)',type),{...settings,convert:true}).migration,'')
  }
  const reduced=base.replace('50','5')
  assert.equal(compare(base,reduced,settings).migration,'')
  assert.match(compare(base,reduced,{...settings,convert:true}).migration,/DATALENGTH/)
})
