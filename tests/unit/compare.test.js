import {test} from 'node:test'
import assert from 'node:assert/strict'
import {compare,dialect} from '../../dist/index.js'
import {readFileSync} from 'node:fs'
const o={collation:'Latin1_General_100_BIN2'}
test('semantic equivalence and canonical normalization',()=>{
  const a='CREATE TABLE T (a integer NOT NULL PRIMARY KEY, b numeric NULL DEFAULT ((0)))'
  const b='CREATE TABLE dbo.[T] (b decimal(18,0) NULL, a int NOT NULL, PRIMARY KEY(a ASC)) ALTER TABLE T ADD DEFAULT (0) FOR b'
  assert.equal(compare(a,b).steps.length,0)
  assert.equal(compare(a,b,{strictOrder:true}).steps.length,2)
  const config={...dialect.defaults,...o}
  const r=dialect.normalize(dialect.parse(readFileSync('tests/fixtures/sqlserver/export.sql','utf8'),'current',config),config)
  assert.deepEqual(r.diagnostics,[])
  assert.deepEqual(dialect.normalize(r,config),r)
})
test('scope, dependencies, risk and guarded absence',()=>{
  const a='CREATE TABLE T(a varchar(100) NULL,b int NULL) CREATE TABLE Extra(x int NULL)'
  const b='CREATE TABLE T(a varchar(200) NULL,c int NULL)'
  const r=compare(a,b,o)
  assert.equal(r.steps.length,3)
  assert.equal(r.steps.find(x=>x.feature==='expand').risk,'locking')
  assert.ok(r.steps.some(x=>x.blockers.includes('INCOMPLETE_EXPORT')))
  assert.ok(r.steps.some(x=>x.possibleRename))
  assert.equal(r.migration,'')
  assert.ok(compare(a,b,{...o,full:true}).incomplete)
  assert.ok(compare(a,b,{...o,full:true,schemas:['dbo'],completeColumns:true,completeIndexes:true,completeConstraints:true}).steps.some(x=>x.feature==='drop-table'))
})
test('preserve literal case, Unicode qualifier and key order',()=>{
  const a="CREATE TABLE T(a varchar(10) NULL CONSTRAINT DF DEFAULT 'A', b int NULL) CREATE INDEX ix ON T(a,b)"
  for(const b of [a.replace("'A'","'a'"),a.replace("'A'","N'A'"),a.replace('(a,b)','(b,a)'),a.replace('varchar','nvarchar')])
    assert.ok(compare(a,b,o).steps.length)
  assert.ok(compare(a,a).incomplete)
})
test('cyclic table references attach after both tables',()=>{
  const r=compare('','CREATE TABLE A(i int PRIMARY KEY,b int NULL REFERENCES B(i)) CREATE TABLE B(i int PRIMARY KEY,a int NULL REFERENCES A(i))')
  assert.equal(r.incomplete,false)
  for(const [i,s] of r.steps.entries()) for(const id of s.depends)assert.ok(r.steps.findIndex(d=>d.id===id)<i)
})
