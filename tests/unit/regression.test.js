import {test} from 'node:test'
import assert from 'node:assert/strict'
import {compare} from '../../dist/index.js'
import {settings} from '../integration/probe.js'

test('malformed export fuzz and limits do not expose scripts',()=>{
  const tokens=['--','/*','*/','[',']','(','?',')',"'","N'","GO\n",';','!','CREATE TABLE','EXEC','\n','IF','""','北京','***']
  let state=7
  for(let i=0;i<500;i++){
    let ddl='EXEC '
    for(let j=0;j<30;j++){
      state=(Math.imul(state,1664525)+1013904223)>>>0
      ddl+=tokens[state%tokens.length]+' '
    }
    const r=compare('',ddl,settings)
    assert.ok(r.incomplete)
    assert.equal(r.migration,'')
  }
  assert.equal(compare('',' '.repeat(4000001)).diagnostics[0].code,'LIMIT')
})
test('large deterministic report across permutations',()=>{
  const t=Array.from({length:2000},(_,i)=>'CREATE TABLE T'+i+' (a int NOT NULL,b bigint NULL);')
  const a=t.join('\n'),b=t.reverse().join('\n')
  const r=compare(a,b)
  assert.equal(r.diff.length,6000)
  assert.equal(r.incomplete,false)
  assert.equal(r.steps.length,0)
})
test('deterministic script across formatting and table order',()=>{
  const a='CREATE TABLE dbo.T(a varchar(100) NULL);'
  const b='CREATE TABLE dbo.B(b int NULL);'
  const expanded=a.replace('100','200')
  const script=compare(a+b,expanded+b,settings).migration
  assert.ok(script)
  assert.equal(script,compare(b+a,b+'/*ignored*/'+expanded.replace('TABLE','table'),settings).migration)
})
test('trusted and disabled states, version gates and dependency order',()=>{
  const a='CREATE TABLE T(x int NULL) ALTER TABLE T WITH CHECK ADD CONSTRAINT CK CHECK(x>0)'
  const b=a+' ALTER TABLE T NOCHECK CONSTRAINT CK'
  assert.deepEqual(compare(a,b).diff.find(x=>x.status==='modified').changes.map(x=>x.property),['disabled','trusted'])
  assert.ok(compare('','CREATE TABLE T(x int NULL) CREATE CLUSTERED COLUMNSTORE INDEX ix ON T ORDER(x)',{version:2019}).incomplete)
})
test('missing export categories are unknown, not drop intent',()=>{
  const a='CREATE TABLE T(i int NULL) CREATE INDEX ix ON T(i)'
  const b='CREATE TABLE T(i int NULL)'
  assert.equal(compare(a,b).diff.find(d=>d.before?.kind==='index').status,'unknown')
  assert.equal(compare(a,b,{completeIndexes:true}).diff.find(d=>d.before?.kind==='index').status,'removed')
})
test('foreign key must reference a known candidate key',()=>{
  const q='CREATE TABLE P(i int NOT NULL) CREATE TABLE C(x int NULL REFERENCES P(i))'
  assert.ok(compare('',q).diagnostics.some(d=>d.code==='REFERENCE_KEY'))
  assert.equal(compare('',q+' CREATE UNIQUE INDEX ix ON P(i)').incomplete,false)
})
test('manual rename mappings validate identity and never enable destructive SQL',()=>{
  const a='CREATE TABLE T(x int NULL, y int NULL)',b='CREATE TABLE T(z int NULL,y int NULL)'
  const r=compare(a,b,{...settings,renames:'dbo.T.x -> dbo.T.z'})
  assert.equal(r.steps.filter(s=>s.rename).length,2)
  assert.equal(r.migration,'')
  for(const renames of ['dbo.T.x -> dbo.T.y','dbo.T.x -> dbo.T.z,dbo.T.x -> dbo.T.z','dbo.T.y -> dbo.T.x','x'])
    assert.ok(compare(a,b,{...settings,renames}).diagnostics.some(d=>d.code==='RENAME'))
})
test('preserve unsupported special DDL in the diagnostic report',()=>{
  for(const [expected,statement] of Object.entries({
    TEMPORAL:'CREATE TABLE X (i int NULL) WITH(SYSTEM_VERSIONING=ON)',
    MEMORY_OPTIMIZED:'CREATE TABLE X (i int NULL) WITH(MEMORY_OPTIMIZED=ON)',
    SPECIAL_INDEX:'CREATE SPATIAL INDEX X ON T(p)',
    GRAPH:'CREATE TABLE X (i int NULL) AS NODE',
    LEDGER:'CREATE TABLE X (i int NULL) WITH(LEDGER=ON)',
    PARTITION_MOVEMENT:'ALTER PARTITION FUNCTION f() SPLIT RANGE (2)',
    EXTERNAL_DEPENDENCY:'CREATE TRIGGER tr ON T FOR INSERT AS PRINT 1'
  })){
    const r=compare('',statement,settings)
    assert.equal(r.contexts.target.unsupported[0].kind,expected)
    assert.equal(r.migration,'')
    assert.ok(r.incomplete)
  }
})
