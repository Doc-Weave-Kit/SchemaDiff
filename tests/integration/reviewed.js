import assert from 'node:assert/strict'
import {trial} from './probe.js'
export function reviewedCases(sql,version){
  const base='CREATE TABLE dbo.WorkItems (id int NOT NULL,v int NULL);'
  const cases=[
    [base.replace('WorkItems','NewItems'),{renames:'dbo.WorkItems -> dbo.NewItems'},'dbo.NewItems','v'],
    [base.replace(',v',',code'),{renames:'dbo.WorkItems.v -> dbo.WorkItems.code'},'dbo.WorkItems','code'],
    [base.replace(',v int NULL',''),{dropColumn:true},'dbo.WorkItems',null],
    ['',{full:true,schemas:['dbo'],dropTable:true,dropColumn:true},null,null]
  ]
  for(const [b,config,t,col] of cases){
    console.log('Reviewed operation',config)
    const o={version,referencesReviewed:true,allowRename:true,...config}
    const r=trial(base,b,o)
    assert.ok(r)
    sql(base+" INSERT WorkItems VALUES(7,9);")
    if(config.dropColumn){
      sql(r.migration,'Trial',/destroy data/)
      sql(t?'UPDATE WorkItems SET v=NULL':'DELETE FROM WorkItems')
    }
    sql("CREATE USER LocalReader WITHOUT LOGIN; GRANT SELECT ON dbo.WorkItems TO LocalReader")
    sql(r.migration,'Trial',/Unexpected schema/)
    sql("REVOKE SELECT ON dbo.WorkItems FROM LocalReader; DROP USER LocalReader")
    sql(r.preflight)
    sql(r.migration.replace("PRINT N'Applied [dbo].[WorkItems]';","THROW 52100,'Injected failure',1;"),'Trial',/Injected failure/)
    sql("IF COL_LENGTH('dbo.WorkItems','v') IS NULL THROW 52102,'Rollback failed',1;")
    assert.match(sql(r.migration),/Applied/)
    sql(r.verify)
    assert.match(sql(r.migration),/Skipped/)
    sql(trial(base,b,{...o,rerun:false}).migration,'Trial',/Unexpected schema/)
    if(t){
      sql(b,'Reference')
      const catalog="SELECT name,TYPE_NAME(user_type_id),max_length,is_nullable FROM sys.columns WHERE object_id=OBJECT_ID('"+t+"') ORDER BY name"
      assert.equal(sql(catalog),sql(catalog,'Reference'))
      sql("IF NOT EXISTS (SELECT 1 FROM "+t+" WHERE id=7"+(col?' AND '+col+'=9':'')+") THROW 52103,'Lost row',1;")
      for(const db of ['Trial','Reference'])sql('DROP TABLE '+t,db)
    }else sql("IF OBJECT_ID('dbo.WorkItems') IS NOT NULL THROW 52104,'Table still present',1;")
  }
  const schema=trial('','CREATE SCHEMA audit_test',{version})
  sql('CREATE SCHEMA audit_test AUTHORIZATION dbo','Reference')
  sql(schema.migration.replace("PRINT N'Applied [dbo].[audit_test]';","THROW 52100,'Injected failure',1;"),'Trial',/Injected failure/)
  assert.match(sql(schema.migration),/Applied/)
  const shape="SELECT name,USER_NAME(principal_id) FROM sys.schemas WHERE name='audit_test'"
  assert.equal(sql(shape),sql(shape,'Reference'))
  sql('DROP SCHEMA audit_test','Reference')
  sql(trial('','CREATE SCHEMA audit_test',{version,rerun:false}).migration,'Trial',/Unexpected schema/)
  assert.match(sql(schema.migration),/Skipped/)
  sql("CREATE TABLE audit_test.X(i int NULL)")
  sql(schema.migration,'Trial',/Unexpected schema/)
  sql('DROP TABLE audit_test.X; DROP SCHEMA audit_test;')
  console.log('Verified isolated schema, rename and no-loss removal')
}
