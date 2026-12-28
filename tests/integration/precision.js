import assert from 'node:assert/strict'
import {trial} from './probe.js'
export function precision(sql,version){
  for(const [from,to,bad,reason,good] of [
    ['decimal(12,4)','decimal(6,2)','999999.9999',/Decimal overflow/,'1234.5600'],
    ['decimal(12,4)','decimal(6,2)','-1.0010',/Decimal rounding/,'-7.1200'],
    ['nvarchar(max)','nvarchar(3)',"N'東京  '",/Byte length/,"N'東京 '"],
    ['varchar(max)','varchar(3)',"'abc '",/Byte length/,"'abc'"]
  ]){
    const a='CREATE TABLE Amounts (id bigint IDENTITY(40,2) NOT NULL, v '+from+' NULL);'
    const b=a.replace(from,to),o={version,convert:true}
    const r=trial(a,b,o)
    assert.ok(r)
    console.log('Testing',from,to,reason)
    sql(a+' INSERT Amounts(v) VALUES('+bad+');')
    sql(b,'Reference')
    sql(r.migration,'Trial',reason)
    sql('UPDATE Amounts SET v='+good+'; INSERT Amounts(v) VALUES(NULL);')
    sql(r.migration.replace("PRINT N'Applied [dbo].[Amounts]';","THROW 52100,'Injected failure',1;"),'Trial',/Injected failure/)
    sql(r.preflight)
    assert.match(sql(r.migration),/Applied/)
    assert.match(sql(r.migration),/Skipped/)
    sql(trial(a,b,{...o,rerun:false}).migration,'Trial',/Unexpected schema/)
    const metadata="SELECT c.name,TYPE_NAME(c.system_type_id),c.max_length,c.precision,c.scale,c.is_nullable,c.is_identity FROM sys.columns c WHERE c.object_id=OBJECT_ID('Amounts') ORDER BY c.column_id"
    assert.equal(sql(metadata),sql(metadata,'Reference'))
    sql("IF NOT EXISTS(SELECT 1 FROM Amounts WHERE id=40 AND v="+good+") OR NOT EXISTS(SELECT 1 FROM Amounts WHERE id=42 AND v IS NULL) THROW 52120,'Identity/data loss',1;")
    sql(trial(a.replace('40,2','1,1'),b.replace('40,2','1,1'),o).migration,'Trial',/Unexpected schema/)
    assert.match(sql(trial(b,a,o).migration),/Applied/)
    for(const db of ['Trial','Reference'])sql('DROP TABLE Amounts',db)
  }
  console.log('Verified identity preservation, decimal exactness and MAX boundaries')
}
