import assert from 'node:assert/strict'
import {trial} from './probe.js'

export function relations(sql,version){
  const make=(a,b,o={})=>{
    const script=trial(a,b,{version,...o})
    assert.ok(script,b)
    return script
  }
  const root='CREATE TABLE ParentKey (a int NOT NULL,b int NOT NULL,CONSTRAINT PK_P PRIMARY KEY NONCLUSTERED(a,b));'
  const child='CREATE TABLE ChildKey (a int NULL,b int NULL); CREATE INDEX IX_C ON ChildKey(a) INCLUDE(b);'
  const fk='ALTER TABLE ChildKey WITH CHECK ADD CONSTRAINT FK_C FOREIGN KEY(a,b) REFERENCES ParentKey(a,b);'
  const ck='ALTER TABLE ChildKey WITH CHECK ADD CONSTRAINT CK_C CHECK(b>=0);'
  const df='ALTER TABLE ChildKey ADD DEFAULT ((7)) FOR b;'
  const a=root+child
  const start=a+ck+df
  const catalog=`SELECT o.name,OBJECT_NAME(o.parent_object_id),o.type FROM sys.objects o WHERE o.parent_object_id IN (OBJECT_ID('ParentKey'),OBJECT_ID('ChildKey')) AND o.type<>'D' ORDER BY o.name;
    SELECT COL_NAME(parent_object_id,parent_column_id), definition, is_system_named FROM sys.default_constraints WHERE parent_object_id=OBJECT_ID('ChildKey');
    SELECT name,definition,is_disabled,is_not_trusted FROM sys.check_constraints WHERE parent_object_id=OBJECT_ID('ChildKey');
    SELECT k.constraint_column_id,COL_NAME(k.parent_object_id,k.parent_column_id),COL_NAME(k.referenced_object_id,k.referenced_column_id) FROM sys.foreign_key_columns k WHERE k.parent_object_id=OBJECT_ID('ChildKey') ORDER BY 1;
    SELECT i.name,ic.key_ordinal,ic.is_descending_key,ic.is_included_column,COL_NAME(i.object_id,ic.column_id) FROM sys.indexes i JOIN sys.index_columns ic ON i.object_id=ic.object_id AND i.index_id=ic.index_id WHERE i.object_id=OBJECT_ID('ChildKey') ORDER BY 1,2;`
  sql(a)
  sql(start,'Reference')
  sql('INSERT ParentKey VALUES(1,1); INSERT ChildKey VALUES(1,-1),(2,1),(NULL,2);')
  const checks=make(a,start)
  sql(checks.migration,'Trial',/CHECK violation/)
  sql("IF OBJECT_ID('CK_C') IS NOT NULL THROW 52101,'Early DDL',1; UPDATE ChildKey SET b=1 WHERE b=-1;")
  sql(checks.migration.replace("PRINT N'Applied [dbo].[ChildKey]';","THROW 52100,'Injected failure',1;"),'Trial',/Injected failure/)
  sql(checks.preflight)
  assert.match(sql(checks.migration),/Applied/)
  assert.match(sql(checks.migration),/Skipped/)
  assert.equal(sql(catalog),sql(catalog,'Reference'))
  sql(make(a,start,{rerun:false}).migration,'Trial',/Unexpected schema/)
  sql(fk,'Reference')
  const foreign=make(start,start+fk)
  sql(foreign.preflight,'Trial',/Orphan data/)
  sql('DELETE ChildKey WHERE a=2;')
  sql(foreign.migration.replace("PRINT N'Applied [dbo].[ChildKey]';","THROW 52100,'Injected failure',1;"),'Trial',/Injected failure/)
  sql("IF OBJECT_ID('FK_C') IS NOT NULL THROW 52101,'Rollback failed',1;")
  assert.match(sql(foreign.migration),/Applied/)
  assert.match(sql(foreign.migration),/Skipped/)
  sql(foreign.verify)
  sql(make(start,start+fk,{rerun:false}).migration,'Trial',/Unexpected schema/)
  assert.equal(sql(catalog),sql(catalog,'Reference'))
  sql("IF (SELECT COUNT(*) FROM ChildKey)<>2 THROW 52101,'Data loss',1; ALTER TABLE ChildKey NOCHECK CONSTRAINT FK_C;")
  sql(foreign.migration,'Trial',/Unexpected schema/)
  sql('ALTER TABLE ChildKey DROP CONSTRAINT FK_C;')
  const changed=start.replace('ON ChildKey(a) INCLUDE(b)','ON ChildKey(b DESC) INCLUDE(a)')
  const rebuild=make(start,changed,{dependencies:true})
  sql(rebuild.migration.replace("PRINT N'Applied [dbo].[ChildKey]';","THROW 52100,'Injected failure',1;"),'Trial',/Injected failure/)
  sql(checks.verify)
  assert.match(sql(rebuild.migration),/Applied/)
  assert.match(sql(rebuild.migration),/Skipped/)
  sql('ALTER TABLE ChildKey DROP CONSTRAINT FK_C; DROP INDEX IX_C ON ChildKey; CREATE INDEX IX_C ON ChildKey(b DESC) INCLUDE(a);','Reference')
  assert.equal(sql(catalog),sql(catalog,'Reference'))
  sql(make(start,changed,{dependencies:true,rerun:false}).migration,'Trial',/Unexpected schema/)
  const last=changed.replace('CREATE INDEX IX_C ON ChildKey(b DESC) INCLUDE(a);','')
  const drop=make(changed,last,{dropIndex:true})
  sql(drop.migration.replace("PRINT N'Applied [dbo].[ChildKey]';","THROW 52100,'Injected failure',1;"),'Trial',/Injected failure/)
  assert.equal(sql(catalog),sql(catalog,'Reference'))
  sql('DROP INDEX IX_C ON ChildKey','Reference')
  sql('ALTER TABLE ChildKey NOCHECK CONSTRAINT CK_C;')
  for(const r of [checks,rebuild,drop])sql(r.migration,'Trial',/Unexpected schema/)
  sql('ALTER TABLE ChildKey WITH CHECK CHECK CONSTRAINT CK_C;')
  assert.match(sql(drop.migration),/Applied/)
  assert.match(sql(drop.migration),/Skipped/)
  assert.equal(sql(catalog),sql(catalog,'Reference'))
  sql(make(changed,last,{dropIndex:true,rerun:false}).migration,'Trial',/Unexpected schema/)
  sql("IF (SELECT COUNT(*) FROM ChildKey)<>2 OR NOT EXISTS(SELECT * FROM ChildKey WHERE a=1 AND b=1) OR NOT EXISTS(SELECT * FROM ChildKey WHERE a IS NULL AND b=2) THROW 52101,'Lost child data',1;")
  for(const db of ['Trial','Reference'])sql('DROP TABLE ChildKey; DROP TABLE ParentKey;',db)
  console.log('Verified CHECK, anonymous default, composite FK, retained index, replacement and removal')
}

export function cyclic(sql,version){
  const ddl=['NorthSide','SouthSide'].map(t=>'CREATE TABLE '+t+' (id int NOT NULL,ref int NULL, CONSTRAINT PK_'+t+' PRIMARY KEY NONCLUSTERED(id));').join(' ')
  const fks=['NorthSide','SouthSide'].map((t,i)=>'ALTER TABLE '+t+' ADD CONSTRAINT FK_'+t+' FOREIGN KEY (ref) REFERENCES '+(i?'NorthSide':'SouthSide')+'(id);').join(' ')
  const r=trial(ddl,ddl+fks,{version})
  assert.ok(r)
  sql(ddl+' INSERT NorthSide VALUES(1,2); INSERT SouthSide VALUES(2,1);')
  sql(ddl+fks,'Reference')
  sql(r.migration.replace("PRINT N'Applied [dbo].[NorthSide]';","THROW 52100,'Injected failure',1;"),'Trial',/Injected failure/)
  sql("IF EXISTS(SELECT * FROM sys.foreign_keys WHERE name IN ('FK_NorthSide','FK_SouthSide')) THROW 52105,'Partial FK',1;")
  assert.match(sql(r.migration),/Applied/)
  assert.equal(sql(r.migration).match(/Skipped/g)?.length,2)
  sql(trial(ddl,ddl+fks,{version,rerun:false}).migration,'Trial',/Unexpected schema/)
  const check="SELECT name,OBJECT_NAME(parent_object_id),OBJECT_NAME(referenced_object_id),is_not_trusted,is_disabled FROM sys.foreign_keys WHERE name IN ('FK_NorthSide','FK_SouthSide') ORDER BY name"
  assert.equal(sql(check),sql(check,'Reference'))
  sql("IF NOT EXISTS(SELECT 1 FROM NorthSide n JOIN SouthSide s ON n.id=s.ref AND s.id=n.ref) THROW 52106,'Lost relationship',1;")
  sql("ALTER TABLE NorthSide NOCHECK CONSTRAINT FK_NorthSide")
  sql(r.migration,'Trial',/Unexpected schema/)
  for(const db of ['Trial','Reference'])sql('ALTER TABLE NorthSide DROP CONSTRAINT FK_NorthSide; ALTER TABLE SouthSide DROP CONSTRAINT FK_SouthSide; DROP TABLE NorthSide,SouthSide;',db)
  console.log('Verified cyclic foreign keys')
}

export function defaults(sql,version){
  const table='CREATE TABLE Rates (id int NOT NULL, rate int NULL);'
  const a=table+' ALTER TABLE Rates ADD CONSTRAINT DF_Rate DEFAULT ((7)) FOR rate;'
  const metadata=`SELECT c.name,TYPE_NAME(c.user_type_id),c.is_nullable,d.name,d.definition
    FROM sys.columns c LEFT JOIN sys.default_constraints d ON d.object_id=c.default_object_id
    WHERE c.object_id=OBJECT_ID('Rates') ORDER BY c.column_id`
  for(const [b,options] of [[a.replace('7','8'),{dependencies:true}],[table,{dropConstraint:true}],
    [a.replace('rate int','rate bigint'),{dependencies:true,convert:true}]]){
    const o={version,...options}
    const r=trial(a,b,o)
    assert.ok(r)
    assert.equal(trial(a,b,{version}),null)
    sql(a+' INSERT Rates(id) VALUES(42);')
    sql(b,'Reference')
    sql(trial(a.replace('7','6'),b,o).migration,'Trial',/Unexpected schema/)
    sql(r.migration.replace("PRINT N'Applied [dbo].[Rates]';","THROW 52100,'Injected failure',1;"),'Trial',/Injected failure/)
    sql(r.preflight)
    assert.match(sql(r.migration),/Applied/)
    assert.match(sql(r.migration),/Skipped/)
    sql(trial(a,b,{...o,rerun:false}).migration,'Trial',/Unexpected schema/)
    assert.equal(sql(metadata),sql(metadata,'Reference'))
    sql("IF NOT EXISTS(SELECT 1 FROM Rates WHERE id=42 AND rate=7) THROW 52201,'Value changed',1;")
    for(const db of ['Trial','Reference'])sql('DROP TABLE Rates',db)
  }
  console.log('Verified default change, explicit drop and dependency restoration')
}

export function backfill(sql,version){
  const a='CREATE TABLE Flags(id int NOT NULL);'
  const b='CREATE TABLE Flags(id int NOT NULL,flag int NOT NULL CONSTRAINT DF_Flag DEFAULT ((7)));'
  const options={version,backfill:true}
  const r=trial(a,b,options)
  assert.ok(r)
  assert.equal(trial(a,b,{version}),null)
  sql(a+' INSERT Flags VALUES(1),(2);')
  sql(b,'Reference')
  sql('ALTER TABLE Flags ADD flag int NULL')
  sql(r.migration,'Trial',/Unexpected schema/)
  sql('ALTER TABLE Flags DROP COLUMN flag')
  sql(r.migration.replace("PRINT N'Applied [dbo].[Flags]';","THROW 52100,'Injected failure',1;"),'Trial',/Injected failure/)
  sql("IF COL_LENGTH('Flags','flag') IS NOT NULL THROW 52101,'Unexpected column',1;")
  sql(r.preflight)
  assert.match(sql(r.migration),/Applied/)
  const catalog="SELECT c.name,c.is_nullable,TYPE_NAME(c.user_type_id),d.name,d.definition FROM sys.columns c LEFT JOIN sys.default_constraints d ON d.object_id=c.default_object_id WHERE c.object_id=OBJECT_ID('Flags') ORDER BY c.name"
  assert.equal(sql(catalog),sql(catalog,'Reference'))
  sql("IF (SELECT COUNT(*) FROM Flags WHERE flag=7)<>2 THROW 52102,'Incorrect backfill',1; UPDATE Flags SET flag=9 WHERE id=1; INSERT Flags(id) VALUES(3);")
  assert.match(sql(r.migration),/Skipped/)
  sql(trial(a,b,{...options,rerun:false}).migration,'Trial',/Unexpected schema/)
  sql("IF NOT EXISTS (SELECT 1 FROM Flags WHERE id=1 AND flag=9) OR NOT EXISTS (SELECT 1 FROM Flags WHERE id=3 AND flag=7) THROW 52103,'Repeated backfill',1;")
  for(const db of ['Trial','Reference'])sql('DROP TABLE Flags',db)
  console.log('Verified explicit integer backfill and preservation of later edits')
}
