import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parse} from '../../dist/dialects/sqlserver/parser.js'
const read=text=>parse(text,'target',{schema:'dbo',version:2022})
test('SSMS batches, typed columns, references and constraints',()=>{
  const r=read(readFileSync('tests/fixtures/sqlserver/export.sql','utf8'))
  assert.deepEqual(r.diagnostics,[])
  assert.equal(r.objects.length,12)
  const column=name=>r.objects.find(x=>x.path[3]===name).native
  assert.equal(column('Tag').type.bytes,40)
  assert.equal(column('Amount').type.scale,2)
  assert.equal(column('FK_Child').delete,'CASCADE')
  assert.deepEqual(column('IX').include,['Amount','Tag'])
})
test('ordered ALTER, partition and columnstore',()=>{
  const r=read(`CREATE PARTITION FUNCTION f(int) AS RANGE RIGHT FOR VALUES (1,2)
  CREATE PARTITION SCHEME s AS PARTITION f ALL TO ([PRIMARY])
  CREATE TABLE T(i int NULL) ON s(i)
  ALTER TABLE T ALTER COLUMN i bigint NOT NULL
  CREATE CLUSTERED COLUMNSTORE INDEX ci ON T ORDER(i) WITH(DATA_COMPRESSION=COLUMNSTORE_ARCHIVE ON PARTITIONS(1)) ON s(i)`)
  assert.deepEqual(r.diagnostics,[])
  assert.equal(r.objects.find(x=>x.kind==='column').native.type.name,'bigint')
})
test('unknown structural syntax fails with editor and source location',()=>{
  for (const s of ['SET QUOTED_IDENTIFIER OFF','EXEC sp_executesql @sql','SELECT x INTO t FROM a','CREATE VIEW v AS SELECT 1','CREATE TABLE a(x int FOO)','CREATE TABLE a(x int,x bit)','CREATE TABLE a(x mytype)','CREATE TABLE a(x decimal(3,4))','IF 1=1 DROP TABLE t','CREATE TABLE db.dbo.t(x int)','CREATE TABLE t(x int) WITH (SYSTEM_VERSIONING=ON)']){
    const r=read('\n'+s)
    assert.equal(r.diagnostics[0]?.severity,'error',s)
    assert.equal(r.diagnostics[0].span.side,'target')
    assert.equal(r.diagnostics[0].span.line,2)
  }
})
