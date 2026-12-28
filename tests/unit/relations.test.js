import test from 'node:test'
import assert from 'node:assert/strict'
import {trial} from '../integration/probe.js'

const a='CREATE TABLE T(id int NOT NULL, v int NULL);'
const b='CREATE TABLE P(id int NOT NULL CONSTRAINT PK PRIMARY KEY NONCLUSTERED);'
const ix='CREATE INDEX IX ON T(id) INCLUDE(v);'
test('modeled predicates protect old objects and approved replacements',()=>{
  const r=trial(a+ix,a+ix+'ALTER TABLE T ADD DEFAULT(1) FOR v')
  assert.match(r.verify,/d.is_system_named=1/)
  assert.match(r.preflight,/sys.index_columns/)
  assert.equal(trial(a+ix,a),null)
  assert.match(trial(a+ix,a,{dropIndex:true}).migration,/DROP INDEX/)
  const changed=ix.replace('(id) INCLUDE(v)','(v DESC)')
  assert.equal(trial(a+ix,a+changed),null)
  assert.match(trial(a+ix,a+changed,{dependencies:true}).migration,/DROP INDEX/)
})
test('foreign keys and checks have typed metadata and data guards',()=>{
  const fk='ALTER TABLE T ADD CONSTRAINT FK FOREIGN KEY(v) REFERENCES P(id)'
  const check='ALTER TABLE T ADD CONSTRAINT CK CHECK (v >= 0)'
  const r=trial(a+b,a+b+fk)
  assert.match(r.preflight,/Orphan data/)
  assert.match(r.verify,/foreign_key_columns/)
  assert.match(trial(a,a+check).preflight,/CHECK violation/)
  assert.equal(trial(a,a+check.replace('v >= 0','ABS(v)>0')),null)
  assert.equal(trial(a+b,a+b+fk+' ON DELETE CASCADE'),null)
})
test('reviewed operations are isolated, reject unapproved changes and guard data',()=>{
  const b=a.replace(', v int NULL','')
  assert.equal(trial(a,b,{dropColumn:true}),null)
  const r=trial(a,b,{dropColumn:true,referencesReviewed:true})
  assert.match(r.migration,/TABLOCKX,HOLDLOCK/)
  assert.match(r.preflight,/IS NOT NULL/)
  assert.doesNotMatch(r.preflight,/DROP COLUMN|TABLOCKX/)
  assert.equal(trial(a,'',{dropTable:true,dropColumn:true,referencesReviewed:true,full:true,schemas:['dbo']}).migration.includes('DROP TABLE'),true)
  const o={renames:'dbo.T.v -> dbo.T.newName',referencesReviewed:true,allowRename:true}
  assert.equal(trial(a,a.replace('v int','newName bigint'),o),null)
  assert.match(trial(a,a.replace('v int','newName int'),o).migration,/sp_rename/)
})
test('decimal rounding, MAX, and unchanged identity metadata',()=>{
  const a='CREATE TABLE T(i bigint IDENTITY(2,3) NOT NULL, v decimal(10,5) NULL)'
  const b=a.replace('10,5','9,3')
  assert.equal(trial(a,b),null)
  const r=trial(a,b,{convert:true})
  assert.match(r.preflight,/Decimal overflow/)
  assert.match(r.preflight,/Decimal rounding/)
  assert.match(r.verify,/sys.identity_columns/)
  assert.equal(trial(a,b.replace('2,3','2,4'),{convert:true}),null)
})
test('filtered index options are typed, never replay expressions',()=>{
  const base=a+' CREATE INDEX IX ON T(id) INCLUDE(v) WHERE v IS NOT NULL WITH(FILLFACTOR=80)'
  const changed=base.replace('80','90')
  const r=trial(base,changed,{dependencies:true})
  assert.match(r.migration,/j.fill_factor =80/)
  assert.match(r.migration,/WHERE \[v\] IS NOT NULL WITH \(FILLFACTOR = 90\)/)
  assert.match(r.verify,/j.filter_definition/)
  assert.equal(trial(a,changed.replace('IS NOT NULL','IS NOT NULL OR id=1')),null)
})
import {settings} from '../integration/probe.js'
import {compare} from '../../dist/index.js'
test('public reviewed changes require boolean confirmation and preserve rename identity',()=>{
  const b=a.replace('v int','newName int')
  const options={...settings,referencesReviewed:true,renames:'dbo.T.v -> dbo.T.newName',allowRename:true}
  const r=compare(a,b,options)
  assert.equal(r.steps.length,1)
  assert.equal(r.steps[0].before.path[3],'v')
  assert.match(r.migration,/sp_rename/)
  for(const key of ['allowRename','confirmDatabase','referencesReviewed','completeColumns'])
    for(const v of [false,'false',1])assert.equal(compare(a,b,{...options,[key]:v}).migration,'')
  assert.match(compare(a,'',{...settings,referencesReviewed:true,dropTable:true,dropColumn:true,full:true,schemas:['dbo']}).migration,/DROP TABLE/)
})
test('guard unmodeled metadata and prohibit a DML-only destination for drops',()=>{
  const o={...settings,full:true,schemas:['dbo'],dropTable:true,dropColumn:true,referencesReviewed:true}
  assert.equal(compare(a,'SELECT 1',o).migration,'')
  const r=compare(a,a.replace('v int','v bigint'),{...settings,convert:true})
  assert.match(r.migration,/sys\.database_permissions/)
  assert.match(r.migration,/sys\.extended_properties/)
  assert.match(r.migration,/TABLOCKX,HOLDLOCK/)
  assert.doesNotMatch(r.preflight+r.verify,/TABLOCKX/)
  const unrelated=compare(a,'CREATE TABLE Other(k int NULL)',o)
  assert.ok(!unrelated.steps.some(s=>s.feature==='add-table'&&s.possibleRename))
})
test('backfill requires an isolated named constant and explicit review',()=>{
  const add=clause=>a.replace(/\);?$/,',x int NOT NULL '+clause+');')
  const b=add('CONSTRAINT DF_X DEFAULT ((7))')
  assert.equal(trial(a,b),null)
  const o={backfill:true}
  assert.match(trial(a,b,o).migration,/DEFAULT \(7\) WITH VALUES/)
  for(const clause of ['','DEFAULT(1)','CONSTRAINT DF_X DEFAULT (1+2)','CONSTRAINT DF_X DEFAULT NULL'])
    assert.equal(trial(a,add(clause),o),null)
  assert.equal(trial(a,b.replace('x int','x varchar(9)'),o),null)
})
