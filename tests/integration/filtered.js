import assert from 'node:assert/strict'
import {trial} from './probe.js'
export function filtered(sql,version){
  const table='CREATE TABLE dbo.Filtered (k int NOT NULL,v int NULL);'
  const src=table+' CREATE NONCLUSTERED INDEX IX_Status ON dbo.Filtered(k) INCLUDE(v) WHERE v IS NOT NULL WITH (FILLFACTOR=85) ON [PRIMARY];'
  const dest=src.replace('(k)','(k DESC)').replace('FILLFACTOR=85','FILLFACTOR=72,PAD_INDEX=ON,ALLOW_PAGE_LOCKS=OFF,STATISTICS_NORECOMPUTE=ON')
  const o={version,dependencies:true}
  const r=trial(src,dest,o)
  assert.ok(r)
  const metadata=`SELECT i.type, i.filter_definition, i.has_filter, i.fill_factor, i.is_padded, i.allow_page_locks,
      st.no_recompute, c.key_ordinal, c.is_descending_key, c.is_included_column, COL_NAME(c.object_id,c.column_id)
    FROM sys.indexes i JOIN sys.index_columns c ON c.object_id=i.object_id AND c.index_id=i.index_id
    JOIN sys.stats st ON st.object_id=i.object_id AND st.stats_id=i.index_id
    WHERE i.object_id=OBJECT_ID('dbo.Filtered') AND i.name='IX_Status' ORDER BY c.index_column_id;`
  sql(src+' INSERT Filtered VALUES(1,10),(2,NULL);')
  sql(dest,'Reference')
  console.log('Filtered source metadata',sql(metadata),sql("SELECT referencing_class,referencing_id,OBJECT_ID('dbo.Filtered'),referencing_minor_id,referenced_id,referenced_minor_id FROM sys.sql_expression_dependencies WHERE referenced_id=OBJECT_ID('dbo.Filtered')"))
  sql("EXEC sys.sp_addextendedproperty @name=N'Description',@value=N'test',@level0type=N'SCHEMA',@level0name=N'dbo',@level1type=N'TABLE',@level1name=N'Filtered',@level2type=N'INDEX',@level2name=N'IX_Status'")
  sql(r.migration,'Trial',/Unexpected schema/)
  sql("EXEC sys.sp_dropextendedproperty @name=N'Description',@level0type=N'SCHEMA',@level0name=N'dbo',@level1type=N'TABLE',@level1name=N'Filtered',@level2type=N'INDEX',@level2name=N'IX_Status'")
  const wrong=trial(src.replace('IS NOT NULL','IS NULL'),dest.replace('IS NOT NULL','IS NULL'),o)
  sql(wrong.migration,'Trial',/Unexpected schema/)
  sql(r.migration.replace("PRINT N'Applied [dbo].[Filtered]';","THROW 52100,'Injected failure',1;"),'Trial',/Injected failure/)
  sql(r.preflight)
  assert.match(sql(r.migration),/Applied/)
  assert.match(sql(r.migration),/Skipped/)
  assert.equal(sql(metadata),sql(metadata,'Reference'))
  sql(trial(src,dest,{...o,rerun:false}).migration,'Trial',/Unexpected schema/)
  sql("IF NOT EXISTS(SELECT 1 FROM Filtered WHERE k=2 AND v IS NULL) OR NOT EXISTS(SELECT 1 FROM Filtered WHERE k=1 AND v=10) THROW 52104,'Lost data',1;")
  for(const db of ['Trial','Reference'])sql('DROP TABLE Filtered',db)
  console.log('Verified explicit filtered index replacement and options')
}
