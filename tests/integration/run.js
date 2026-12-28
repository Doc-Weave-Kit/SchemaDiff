import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {trial,current,target} from './probe.js'
import {relations,cyclic,defaults,backfill} from './relations.js'
import {columnstore} from './columnstore.js'
import {reviewedCases} from './reviewed.js'
import {precision} from './precision.js'
import {filtered} from './filtered.js'
import {contention} from './concurrency.js'
import {compare} from '../../dist/index.js'
import {settings} from './probe.js'
const version=Number(process.argv[2])
assert.ok([2019,2022].includes(version))
function sql(text,db='Trial',error){
  const r=spawnSync('docker',['exec','-i','schemadiff-test','/bin/bash','-c',
    'export SQLCMDPASSWORD="$MSSQL_SA_PASSWORD"; exec /opt/mssql-tools18/bin/sqlcmd -I -b -C -S localhost -U sa -d '+db+' -h -1 -W -x'],
    {input:'SET NOCOUNT ON;\nGO\n'+text+'\nGO\n',encoding:'utf8',timeout:60000})
  if(r.error)throw r.error
  const log=r.stdout+r.stderr
  if(error){assert.notEqual(r.status,0,log);assert.match(log,error)}
  else assert.equal(r.status,0,log)
  return log.trim()
}
for(const db of ['Trial','Reference'])sql('CREATE DATABASE '+db+' COLLATE Latin1_General_100_BIN2;','master')
const suite=process.argv[3]||'all'
assert.ok(['all','columns','keys','core','references','storage','defaults'].includes(suite))
const request=(a,b,opts={})=>compare(a,b,{...settings,version,...opts}).migration
if(suite==='all'||suite==='storage'){
  reviewedCases(sql,version)
  columnstore(sql,version)
  precision(sql,version)
}
if(suite==='all'||suite==='columns'){
  // Exercise the actual public entry point for the one-column guard.
  const one='CREATE TABLE dbo.OneColumn (v varchar(100) NULL);'
  const widened=one.replace('100','200')
  const expand=request(one,widened)
  assert.ok(expand)
  sql(one)
  sql("INSERT OneColumn VALUES ('a  '),(NULL);")
  assert.match(sql(expand),/Applied/)
  assert.match(sql(expand),/Skipped/)
  sql("IF COL_LENGTH('OneColumn','v')<>200 OR NOT EXISTS(SELECT 1 FROM OneColumn WHERE DATALENGTH(v)=3) THROW 52003,'Expansion failed',1;")
  sql('DROP TABLE OneColumn')
  for(const definition of ['v int IDENTITY(1,1) NOT NULL','id int NOT NULL, v AS CAST(id AS varchar(100))','v varchar(100) NULL DEFAULT (0)','v varchar(100) NULL, extra int NULL']){
    console.log('Testing drift',definition)
    sql('CREATE TABLE OneColumn ('+definition+')')
    sql(expand,'Trial',/Unexpected schema/)
    sql('DROP TABLE OneColumn')
  }
  sql(expand,'Trial',/Unexpected schema/)
  sql(one)
  sql("INSERT OneColumn VALUES ('a  '); IF NOT EXISTS(SELECT 1 FROM OneColumn WHERE DATALENGTH(v)=3 AND v='a') THROW 52006,'Seed missing before migration',1;")
  const direct=request(one,widened,{rerun:false})
  assert.match(sql(direct),/Applied/)
  sql(direct,'Trial',/Unexpected schema/)
  const tightened=widened.replace(' NULL',' NOT NULL')
  for(const [from,to] of [[widened,tightened],[tightened,widened]]){
    sql(to,'Reference')
    const plan=request(from,to)
    sql('ALTER TABLE OneColumn ADD stray int NULL')
    sql(plan,'Trial',/Unexpected schema/)
    sql('ALTER TABLE OneColumn DROP COLUMN stray')
    sql(plan.replace("PRINT N'Applied [dbo].[OneColumn]';","THROW 52100,'Injected failure',1;"),'Trial',/Injected failure/)
    assert.match(sql(plan),/Applied/)
    assert.match(sql(plan),/Skipped/)
    sql(request(from,to,{rerun:false}),'Trial',/Unexpected schema/)
    const catalog="SELECT name,TYPE_NAME(user_type_id),max_length,is_nullable,collation_name FROM sys.columns WHERE object_id=OBJECT_ID('OneColumn')"
    assert.equal(sql(catalog),sql(catalog,'Reference'))
    sql("IF NOT EXISTS(SELECT 1 FROM OneColumn WHERE DATALENGTH(v)=3 AND v='a') THROW 52003,'Lost row',1;")
    sql('DROP TABLE OneColumn','Reference')
  }
  sql('CREATE VIEW dbo.Dependency AS SELECT v FROM dbo.OneColumn')
  sql(expand,'Trial',/Unexpected schema/)
  sql('DROP VIEW dbo.Dependency')
  sql('DROP TABLE OneColumn')
  console.log('Public API passed isolated expansion, identity, computed, default, nullability and view checks')
}
if(suite==='all'||suite==='keys'){
  const additions=[
    'CREATE NONCLUSTERED INDEX IX ON dbo.Items (a DESC, b ASC) INCLUDE(c);',
    'CREATE UNIQUE NONCLUSTERED INDEX IX ON dbo.Items(a);',
    'ALTER TABLE dbo.Items ADD CONSTRAINT PK_Items PRIMARY KEY NONCLUSTERED (a,b);',
    'ALTER TABLE dbo.Items ADD CONSTRAINT UQ_Items UNIQUE NONCLUSTERED (b);',
    'ALTER TABLE dbo.Items ADD CONSTRAINT DF_Items DEFAULT ((7)) FOR b;'
  ]
  const items='CREATE TABLE dbo.Items (a int NOT NULL,b bigint NOT NULL,c varchar(10) NULL);'
  const details=`SELECT i.name,i.type,i.is_unique,i.is_primary_key,i.is_unique_constraint,c.name,k.key_ordinal,k.is_descending_key,k.is_included_column
   FROM sys.indexes i JOIN sys.index_columns k ON k.object_id=i.object_id AND i.index_id=k.index_id
   JOIN sys.columns c ON c.object_id=i.object_id AND c.column_id=k.column_id WHERE i.object_id=OBJECT_ID('dbo.Items') ORDER BY c.name;
   SELECT name,definition FROM sys.default_constraints WHERE parent_object_id=OBJECT_ID('dbo.Items');`
  for(const add of additions){
    const script=request(items,items+add)
    assert.ok(script)
    sql(items);sql(items+add,'Reference')
    sql("INSERT Items VALUES(1,1,'a'),(1,1,'b')")
    if(!add.includes('DEFAULT')&&!add.includes('INDEX IX ON dbo.Items (a DESC')){
      sql(script,'Trial',/Duplicate keys/)
    }
    sql("DELETE FROM Items WHERE c='b'")
    sql(script.replace("PRINT N'Applied [dbo].[Items]';","THROW 52100,'Injected failure',1;"),'Trial',/Injected failure/)
    assert.match(sql(script),/Applied/)
    assert.match(sql(script),/Skipped/)
    sql(request(items,items+add,{rerun:false}),'Trial',/Unexpected schema/)
    assert.equal(sql(details),sql(details,'Reference'))
    sql("IF NOT EXISTS(SELECT 1 FROM Items WHERE a=1 AND b=1 AND c='a') THROW 52004,'Lost row',1;")
    sql('DROP TABLE Items')
    sql('DROP TABLE Items','Reference')
    sql(items+(add.includes('DEFAULT')?add.replace('7','9'):add.includes('INDEX')?'CREATE INDEX IX ON Items(b DESC);':add.replace('(a,b)','(b,a)').replace('(b);','(a);')))
    sql(script,'Trial',/Unexpected schema/)
    sql('DROP TABLE Items')
  }
  console.log('Verified secondary index, PK, UQ and default guards')

  // Explicit opt-in. Ordinary comparison keeps reviewed conversions off.
  for(const [from,to,bad,good,reason] of [
    ['varchar(20)','varchar(3)',"'a   '","'a  '",/Byte length/],
    ['nvarchar(20)','nvarchar(3)',"N'東京  '","N'東京 '",/Byte length/],
    ['bigint','int','2147483648','-2147483648',/Integer overflow/],
    ['bigint','int','-2147483649','2147483647',/Integer overflow/]
  ]){
    const original='CREATE TABLE dbo.Reduced (v '+from+' NULL)'
    const reduced=original.replace(from,to)
    const script=request(original,reduced,{convert:true})
    assert.ok(script)
    assert.equal(request(original,reduced),'')
    sql(original)
    sql(reduced,'Reference')
    sql('ALTER TABLE Reduced ADD unexpected int NULL')
    sql(script,'Trial',/Unexpected schema/)
    sql('ALTER TABLE Reduced DROP COLUMN unexpected')
    sql('INSERT Reduced VALUES ('+bad+')')
    sql(script,'Trial',reason)
    sql('TRUNCATE TABLE Reduced; INSERT Reduced VALUES ('+good+'),(NULL)')
    sql(script.replace("PRINT N'Applied [dbo].[Reduced]';","THROW 52100,'Injected failure',1;"),'Trial',/Injected failure/)
    assert.match(sql(script),/Applied/)
    assert.match(sql(script),/Skipped/)
    sql("IF NOT EXISTS (SELECT 1 FROM Reduced WHERE v="+good+" AND DATALENGTH(v)=DATALENGTH(CAST("+good+" AS "+to+"))) OR NOT EXISTS(SELECT 1 FROM Reduced WHERE v IS NULL) THROW 52005,'Failed narrowing',1;")
    sql(request(original,reduced,{convert:true,rerun:false}),'Trial',/Unexpected schema/)
    const shape="SELECT name,TYPE_NAME(user_type_id),max_length,is_nullable,collation_name FROM sys.columns WHERE object_id=OBJECT_ID('Reduced')"
    assert.equal(sql(shape),sql(shape,'Reference'))
    sql('DROP TABLE Reduced','Reference')
    if(from==='bigint')assert.match(sql(request(reduced,original,{convert:true})),/Applied/)
    sql('DROP TABLE Reduced')
  }
  console.log('Verified byte limits including trailing spaces and signed integer bounds')
}
if(suite==='all'||suite==='core'){
  await contention(sql,version)
  sql(target,'Reference')
  sql(current)
  sql("INSERT A VALUES(7,'ab  '); INSERT B VALUES(N'東京  ');")
  const {migration,verify,preflight}=trial(current,target,{version})
  const strict=trial(current,target,{version,rerun:false}).migration
  sql(migration,'Reference',/Unexpected database/)
  sql('BEGIN TRAN;\n'+migration,'Trial',/Ambient/)
  sql("CREATE USER tester WITHOUT LOGIN;")
  sql("EXECUTE AS USER='tester';\n"+migration,'Trial',/Insufficient metadata/)
  sql(preflight)
  sql(verify,'Trial',/Target mismatch/)
  for(const t of ['varchar(50) NULL','varchar(300) NULL','nvarchar(100) NULL','varchar(100) NOT NULL','varchar(100) COLLATE SQL_Latin1_General_CP1_CI_AS NULL']){
    sql('ALTER TABLE A ALTER COLUMN v '+t)
    sql(migration,'Trial',/Unexpected schema/)
  }
  sql('ALTER TABLE A ALTER COLUMN v varchar(100) COLLATE Latin1_General_100_BIN2 NULL')
  sql('CREATE INDEX ix ON A(id)')
  sql(migration,'Trial',/Unexpected schema/)
  sql('DROP INDEX ix ON A')
  sql('ALTER TABLE A ADD CONSTRAINT ck CHECK(id>0)')
  sql(migration,'Trial',/Unexpected schema/)
  sql('ALTER TABLE A DROP CONSTRAINT ck')
  sql('INSERT B VALUES(NULL)')
  sql(migration,'Trial',/NULL data/)
  sql('DELETE FROM B WHERE w IS NULL')
  sql('CREATE TABLE C (c int NOT NULL)')
  sql(migration,'Trial',/Unexpected schema/)
  sql('DROP TABLE C')
  sql("IF COL_LENGTH('A','v')<>100 THROW 52000,'Early mutation',1;")
  const broken=migration.replace("PRINT N'Applied [dbo].[A]';","THROW 52001, 'Injected failure', 1;")
  assert.notEqual(broken,migration)
  sql(broken,'Trial',/Injected failure/)
  sql("IF COL_LENGTH('A','v')<>100 OR COL_LENGTH('A','x') IS NOT NULL THROW 52000,'Rollback failed',1;")
  assert.match(sql(migration),/Applied/)
  sql(verify)
  const independent=`SELECT t.name,c.name,TYPE_NAME(c.user_type_id),c.max_length,c.is_nullable,c.collation_name
   FROM sys.tables t JOIN sys.columns c ON t.object_id=c.object_id ORDER BY t.name,c.name;`
  assert.equal(sql(independent),sql(independent,'Reference'))
  sql("IF NOT EXISTS(SELECT 1 FROM A WHERE id=7 AND v='ab' AND DATALENGTH(v)=4 AND x IS NULL) OR NOT EXISTS(SELECT 1 FROM B WHERE w=N'東京' AND DATALENGTH(w)=8) THROW 52002,'Data loss',1;")
  const second=sql(migration)
  assert.equal((second.match(/Skipped/g)||[]).length,3)
  assert.doesNotMatch(second,/Applied/)
  sql(strict,'Trial',/Unexpected schema/)
  sql('ALTER TABLE A DROP COLUMN v')
  sql(migration,'Trial',/Unexpected schema/)
  console.log('Verified SQL Server',version,'heap recipe and drift matrix')
}
if(suite==='all'||suite==='references'){
  cyclic(sql,version)
  relations(sql,version)
}
if(suite==='all'||suite==='defaults'){
  backfill(sql,version)
  defaults(sql,version)
  filtered(sql,version)
}
