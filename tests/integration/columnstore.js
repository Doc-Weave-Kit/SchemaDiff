import assert from 'node:assert/strict'
import {trial} from './probe.js'

export const history='CREATE TABLE HistoryRows (d int NOT NULL, i bigint NULL);'
export const range='CREATE PARTITION FUNCTION PF(int) AS RANGE RIGHT FOR VALUES(2,4); CREATE PARTITION SCHEME PS AS PARTITION PF ALL TO ([PRIMARY]);'
export const aligned=range+history.replace(');',') ON PS(d);')
export const archive='CREATE CLUSTERED COLUMNSTORE INDEX MainCCI ON HistoryRows WITH(DATA_COMPRESSION=COLUMNSTORE_ARCHIVE ON PARTITIONS(1)) ON PS(d);'

export function columnstore(sql,version){
  const actual=`SELECT i.name,i.type,i.is_disabled,ds.name,p.partition_number,p.data_compression
    FROM sys.indexes i JOIN sys.data_spaces ds ON i.data_space_id=ds.data_space_id
    JOIN sys.partitions p ON p.object_id=i.object_id AND p.index_id=i.index_id
    WHERE i.object_id=OBJECT_ID('HistoryRows') ORDER BY i.index_id,p.partition_number;
    SELECT i.name,c.name,ic.partition_ordinal${version===2022?',ic.column_store_order_ordinal':''}
    FROM sys.index_columns ic JOIN sys.indexes i ON i.object_id=ic.object_id AND ic.index_id=i.index_id
    JOIN sys.columns c ON c.object_id=i.object_id AND c.column_id=ic.column_id
    WHERE i.object_id=OBJECT_ID('HistoryRows') ORDER BY i.name,c.name;`
  for(const [a,add] of [[history,'CREATE NONCLUSTERED COLUMNSTORE INDEX NCCI ON HistoryRows(d,i);'],
    [history,'CREATE CLUSTERED COLUMNSTORE INDEX MainCCI ON HistoryRows'+(version===2022?' ORDER(d)':'')+';'],
    [aligned,archive]]){
    console.log('Testing',add)
    const r=trial(a,a+add,{version,columnstore:true})
    assert.ok(r)
    sql(a)
    sql(a+add,'Reference')
    console.log('Reference shape',sql(actual,'Reference'))
    sql('INSERT HistoryRows VALUES (1,9),(2,NULL),(4,11)')
    if(a===aligned){
      const drift=trial(a.replace('2,4','2,5'),a.replace('2,4','2,5')+add,{version,columnstore:true})
      sql(drift.migration,'Trial',/Unexpected schema/)
    }
    sql('ALTER TABLE HistoryRows ADD stray int NULL')
    sql(r.migration,'Trial',/Unexpected schema/)
    sql('ALTER TABLE HistoryRows DROP COLUMN stray')
    sql(r.preflight)
    sql(r.migration.replace("PRINT N'Applied [dbo].[HistoryRows]';","THROW 52100,'Injected failure',1;"),'Trial',/Injected failure/)
    sql("IF EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('HistoryRows') AND type IN(5,6)) THROW 52200,'Rollback failed',1;")
    assert.match(sql(r.migration),/Applied/)
    sql(r.verify)
    assert.match(sql(r.migration),/Skipped/)
    sql(trial(a,a+add,{version,columnstore:true,rerun:false}).migration,'Trial',/Unexpected schema/)
    assert.equal(sql(actual),sql(actual,'Reference'))
    sql("IF (SELECT COUNT(*) FROM HistoryRows)<>3 OR NOT EXISTS(SELECT 1 FROM HistoryRows WHERE d=2 AND i IS NULL) OR (SELECT SUM(i) FROM HistoryRows)<>20 THROW 52201,'Lost data',1;")
    if(a===aligned){
      sql('ALTER INDEX MainCCI ON HistoryRows REBUILD PARTITION=1 WITH(DATA_COMPRESSION=COLUMNSTORE)')
      sql(r.migration,'Trial',/Unexpected schema/)
    }
    for(const db of ['Trial','Reference'])sql('DROP TABLE HistoryRows;'+(a===aligned?' DROP PARTITION SCHEME PS; DROP PARTITION FUNCTION PF;':''),db)
  }
  console.log('Verified CCI, NCCI, partition boundaries, compression and rerun')
}
