import {test} from 'node:test'
import assert from 'node:assert/strict'
import {compare} from '../../dist/index.js'
import {settings} from '../integration/probe.js'

test('batch settings, ignored payloads and multi-column ALTER transitions',()=>{
  const a=`SET ANSI_NULL_DFLT_ON ON
    CREATE TABLE dbo.T(i int)
    ALTER TABLE T ADD a int,b int
    ALTER TABLE T DROP COLUMN a,b
    INSERT INTO T VALUES (2)
    UPDATE T SET i=1
    DELETE FROM T
    GO`
  const r=compare(a,'CREATE TABLE T(i int NULL)')
  assert.equal(r.steps.length,0)
  assert.equal(r.diagnostics.filter(d=>d.code==='IGNORED').length,3)
  assert.equal(r.incomplete,false)
  assert.ok(compare('','SET ANSI_NULL_DFLT_ON OFF CREATE TABLE T(i int)').incomplete)
})
test('forward declared type retains its identity and base metadata',()=>{
  const a='CREATE TABLE T(x report.Code) CREATE TYPE report.Code FROM nvarchar(8) NOT NULL'
  const r=compare(a,a,settings)
  assert.deepEqual(r.diagnostics,[])
  const x=r.diff.find(d=>d.after.kind==='column').after
  assert.equal(x.native.type.base.bytes,16)
  assert.equal(x.native.nullable,false)
  assert.ok(x.refs.some(p=>p[0]==='@type'))
  assert.ok(compare('','CREATE TABLE T(x XML(DOCUMENT dbo.C) NULL)').diagnostics.some(d=>d.code==='TYPED_XML'))
})
test('named/anonymous keys, explicit matching policies and string case',()=>{
  const a="CREATE TABLE T(i int CONSTRAINT PK PRIMARY KEY, s nvarchar(8) DEFAULT N'A' NULL) CREATE INDEX IX ON T(i) INCLUDE(s)"
  const b=a.replace('PK ','P2 ').replace('IX ','Other ')
  const r=compare(a,b,{...settings,matchConstraints:true,matchIndexes:true})
  assert.equal(r.steps.length,2)
  assert.ok(r.diff.filter(d=>d.status==='modified').every(d=>d.changes[0].property==='name'))
  assert.equal(r.migration,'')
  const opts={...settings,names:'ascii-ci'}
  assert.equal(compare(a,a.replaceAll('i ','I ').replace('(i)','(I)'),opts).steps.length,0)
  assert.ok(compare(a,a.replace("'A'","'a'"),opts).steps.length)
  assert.ok(compare(a,a+' CREATE INDEX IX2 ON T(i) INCLUDE(s)',{...settings,matchIndexes:true}).incomplete)
})
test('SSMS index defaults, disabled state, partition destinations and order',()=>{
  const a='CREATE TABLE T(i int NULL) CREATE INDEX X ON T(i)'
  assert.equal(compare(a,a+' WITH (PAD_INDEX=OFF,ONLINE=OFF,ALLOW_ROW_LOCKS=ON)').steps.length,0)
  assert.equal(compare(a,a+' ALTER INDEX X ON T DISABLE ALTER INDEX X ON T REBUILD').steps.length,0)
  const p='CREATE PARTITION FUNCTION f(int) AS RANGE RIGHT FOR VALUES(2,5) CREATE PARTITION SCHEME ps AS PARTITION f ALL TO ([PRIMARY])'
  const t=p+' ALTER PARTITION SCHEME ps NEXT USED [Archive]'
  assert.equal(compare(p,t).steps.length,1)
  for(const ddl of [p.replace('2,5','5,2'),p.replace('ALL TO','TO'),a+' WITH(FILLFACTOR=120)',a+' INCLUDE(i)',a+' WITH(DATA_COMPRESSION=PAGE ON PARTITIONS(5 TO 2))'])
    assert.ok(compare('',ddl).incomplete,ddl)
})
test('column attributes and temporal precision survive normalization',()=>{
  const ddl='CREATE TABLE T(rv rowversion, i int SPARSE NULL, allcols xml COLUMN_SET FOR ALL_SPARSE_COLUMNS, d datetime2 NULL, n decimal NULL)'
  const r=compare(ddl,ddl.replace('datetime2','datetime2(7)').replace('decimal','numeric(18,0)'))
  assert.ok(r.diff.some(d=>d.after.native.columnSet))
  assert.ok(!r.steps.some(s=>['d','n','rv'].includes(s.after?.path[3])))
})
test('review graph includes partition key, filegroups, temporal history and trigger target',()=>{
  const q='CREATE PARTITION FUNCTION f(int) AS RANGE RIGHT FOR VALUES(2) CREATE PARTITION SCHEME ps AS PARTITION f ALL TO ([PRIMARY]) CREATE TABLE T(i int NULL) ON ps(i)'
  const r=compare('',q+' CREATE TABLE A(id int) WITH(SYSTEM_VERSIONING=ON(HISTORY_TABLE=dbo.H)) CREATE TRIGGER tr ON T FOR DELETE AS PRINT 1')
  const edges=r.contexts.target.edges
  for(const kind of ['partition-key','placement','history','trigger'])assert.ok(edges.some(e=>e.kind===kind),kind)
  assert.ok(r.incomplete)
  assert.equal(r.migration,'')
})
