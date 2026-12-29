// Consumer-side audit. Import only the public entry point. The expected
// operations and safety checks are deliberately independent of the planner.
import assert from 'node:assert/strict'
import {compare} from '../../dist/index.js'

const t='CREATE TABLE T (a int NOT NULL,b int NULL);'
const pk='ALTER TABLE T ADD CONSTRAINT PK_T PRIMARY KEY NONCLUSTERED(a);'
const df='ALTER TABLE T ADD CONSTRAINT DF_T DEFAULT (1) FOR b;'
const ix='CREATE INDEX IX_T ON T(a) INCLUDE(b) WHERE b IS NOT NULL WITH(FILLFACTOR=80);'
const parent='CREATE TABLE P (x int NOT NULL CONSTRAINT PK_P PRIMARY KEY NONCLUSTERED);'
const fk='ALTER TABLE T ADD CONSTRAINT FK_T FOREIGN KEY(a) REFERENCES P(x);'
const reviewed={referencesReviewed:true}
const fixtures=[
  ['', 'CREATE SCHEMA Extra', {}, 'CREATE SCHEMA'],
  ['',t,{},'CREATE TABLE'],
  [t,t.replace(');',',c bigint NULL);'),{},'ADD [c]'],
  [t,t.replace('b int','b bigint'),{convert:true},'ALTER COLUMN'],
  [t,t.replace('b int NULL','b int NOT NULL'),{},'NULL data'],
  [t,t.replace(');',',x int NOT NULL CONSTRAINT DF_X DEFAULT (1));'),{backfill:true},'WITH VALUES'],
  [t,t+pk,{},'PRIMARY KEY'],
  [t,t+df,{},'DEFAULT'],
  [t+df,t+df.replace('(1)','(2)'),{dependencies:true},'DROP CONSTRAINT'],
  [t+df,t,{dropConstraint:true},'DROP CONSTRAINT'],
  [t,t+'ALTER TABLE T ADD DEFAULT (3) FOR b;',{},'ADD DEFAULT'],
  [t,t+'ALTER TABLE T ADD CONSTRAINT CK_T CHECK(b>=0);',{},'CHECK violation'],
  [t+parent,parent+t+fk,{},'Orphan data'],
  [t,t+ix,{},'CREATE NONCLUSTERED INDEX'],
  [t+ix,t+ix.replace('80','75'),{dependencies:true},'DROP INDEX'],
  [t+ix,t,{dropIndex:true},'DROP INDEX'],
  [t,t+'CREATE CLUSTERED COLUMNSTORE INDEX CC ON T;',{columnstore:true},'CLUSTERED COLUMNSTORE'],
  [t,t.replace('b int','c int'),{...reviewed,allowRename:true,renames:'dbo.T.b -> dbo.T.c'},'sp_rename'],
  [t,t.replace(',b int NULL',''),{...reviewed,dropColumn:true},'DROP COLUMN'],
  [t,'',{...reviewed,dropTable:true,dropColumn:true,full:true,schemas:['dbo']},'DROP TABLE']
]
export function releaseCases(){
  const cases=[]
  for(const version of [2019,2022])for(const [a,b,flags,operation] of fixtures){
    const options={version,database:'Review',collation:'Latin1_General_100_BIN2',
      confirmDatabase:true,maintenance:true,completeColumns:true,completeIndexes:true,completeConstraints:true,...flags}
    const r=compare(a,b,options)
    assert.ok(!r.blocked&&r.migration.includes(operation),operation+' '+JSON.stringify(r.steps.map(s=>s.blockers)))
    for(const k of ['maintenance','confirmDatabase','completeIndexes','completeColumns','completeConstraints'])
      assert.equal(compare(a,b,{...options,[k]:false}).migration,'')
    for(const bad of ['EXEC dbo.sp_rename N\'a\',N\'b\';','SELECT 1 INTO NewTable;','IF 1=1 DROP TABLE T;','ALTER TABLE T SWITCH TO Other;']){
      assert.equal(compare(a,b+'\n'+bad,options).migration,'')
    }
    assert.equal(compare(a,b,{...options,database:"x'; DROP TABLE T;--"}).migration,'')
    assert.equal(compare("PRINT 'not_from_export';"+a,b,options).migration,r.migration)
    for(const read of [r.preflight,r.verify]){
      assert.doesNotMatch(read,/\b(?:CREATE|ALTER|DROP|MERGE|INSERT|DELETE|UPDATE|TABLOCKX|sp_rename)\b/i)
      assert.match(read,/THROW 51003/)
    }
    let pos=-1
    for(const token of ['@@TRANCOUNT','DB_NAME()','VIEW DEFINITION','XACT_ABORT ON','BEGIN TRY','BEGIN TRANSACTION',
      'sp_getapplock','THROW 51005','PRINT N\'Applied','THROW 51007','COMMIT TRANSACTION','BEGIN CATCH','ROLLBACK TRANSACTION','THROW;']){
      pos=r.migration.indexOf(token,pos+1)
      assert.ok(pos!==-1,operation+' missing or misplaced '+token)
    }
    assert.ok(r.basic.includes(operation),operation)
    for(const sql of [r.basic,r.migration,r.preflight,r.verify]){
      cases.push({version,sql,accepted:true})
      for(const [,body] of sql.matchAll(/EXEC sys\.sp_executesql N'((?:[^']|'')*)';/g))
        cases.push({version,sql:body.replaceAll("''","'"),accepted:true})
    }
  }
  return cases
}
