import test from 'node:test'
import assert from 'node:assert/strict'
import {compare} from '../../dist/index.js'
import {examples,demoOptions} from '../../dist/ui/examples.js'
import {settings} from '../integration/probe.js'

const expected={
  expand:'ALTER TABLE [dbo].[Customer] ALTER COLUMN [Name] VARCHAR(200) NULL;',
  drift:'[Name] VARCHAR(200) NULL;',index:'CREATE NONCLUSTERED INDEX [IX_Customer]',
  check:'ADD CONSTRAINT [CK_Id]',same:null,partial:null,cci:'MANUAL_ONLY',
  rename:'POSSIBLE_RENAME',aligned:'COLUMNSTORE_DISABLED',keys:'DEPENDENCIES'
}
test('every built-in example has distinct fresh and approved outcomes',()=>{
  assert.deepEqual(Object.keys(examples).sort(),Object.keys(expected).sort())
  for(const [id,pair] of Object.entries(examples)){
    const r=compare(...pair),value=expected[id]
    assert.equal(r.migration+r.verify+r.preflight,'',id)
    if(value===null){
      assert.equal(r.incomplete||r.blocked||!!r.basic||!!r.steps.length,false,id)
    }else if(value.includes(' ')){
      assert.ok(r.basic.includes(value),id)
      assert.ok(r.blocked)
      assert.doesNotMatch(r.basic,/DROP COLUMN|BEGIN TRANSACTION|sp_executesql|COLLATE/)
    }else{
      assert.equal(r.basic,'',id)
      assert.ok(r.steps.some(s=>s.blockers.includes(value)),id)
    }
    const g=compare(...pair,{...settings,...demoOptions[id]})
    if(['same','partial','cci'].includes(id)){
      assert.equal(g.basic+g.migration,'')
      assert.equal(g.blocked,id==='cci')
      assert.ok(!demoOptions[id])
    }else{
      assert.match(g.migration,/BEGIN TRANSACTION/)
      assert.ok(g.basic&&g.verify&&g.preflight&&demoOptions[id],id)
      if(id==='keys')assert.match(g.basic,/DROP CONSTRAINT.*DROP INDEX.*DEFAULT.*CREATE NONCLUSTERED INDEX/s)
      if(id==='aligned')assert.match(g.basic,/CREATE CLUSTERED COLUMNSTORE INDEX/)
      if(id==='rename')assert.match(g.basic,/sp_rename/)
    }
  }
})
const table=t=>'CREATE TABLE dbo.[Order]] Detail] ([N]]ame] '+t+' NULL);'
test('preserve quoted identifiers, explicit collation, nullability and byte limits including MAX',()=>{
  for(const type of ['varchar','nvarchar']){
    const a=table(type+'(10)'),b=table(type+'(20)'),m=table(type+'(MAX)')
    const col=' COLLATE SQL_Latin1_General_CP1_CI_AS'
    const r=compare(table(type+'(10)'+col),table(type+'(20)'+col).replace(' NULL',' NOT NULL'))
    assert.ok(r.basic.includes('ALTER TABLE [dbo].[Order]] Detail] ALTER COLUMN [N]]ame] '+type.toUpperCase()+'(20)'+col+' NOT NULL;'))
    assert.match(r.basic,/IS NULL/)
    for(const [src,dest] of [[b,a],[m,a],[a,m]]){
      assert.equal(compare(src,dest).basic,'')
      const approved=compare(src,dest,{convert:true})
      assert.equal(approved.migration,'')
      if(dest===a)assert.ok(approved.basic.includes('DATALENGTH([N]]ame]) > '+(type==='varchar'?10:20)))
      else assert.match(approved.basic,/\(MAX\)/)
    }
  }
})
test('decimal loss checks, no unsafe conversions or silent selection',()=>{
  const a=table('decimal(10,3)'),b=table('decimal(7,2)')
  assert.equal(compare(a,b).basic,'')
  const r=compare(a,b,{convert:true})
  assert.match(r.basic,/Decimal overflow/)
  assert.match(r.basic,/Decimal rounding/)
  assert.match(r.basic,/DECIMAL\(7,2\) NULL/)
  for(const extra of [{selected:[]},{convert:'yes'},{full:true},{strictOrder:true}]){
    assert.equal(compare(a,b,{convert:true,...extra}).basic,'')
  }
  for(const bad of [b+' EXEC (@x)',b+' ALTER TABLE Other SPLIT',table('nvarchar(5)'),table('int')])
    assert.equal(compare(a,bad,{convert:true}).basic,'')
  const [x,y]=examples.expand
  assert.equal(compare(x,y+" CREATE TABLE Other (x xml NULL)").basic,'')
  assert.equal(compare(x,y.replace('NULL\n','COLLATE [X; DROP TABLE T] NULL\n'),{convert:true}).basic,'')
  assert.equal(compare(x,y+' INSERT INTO T VALUES(42)').basic,compare(x,y).basic)
})
test('dependency, rename and destructive gates remain independent of deployment confirmations',()=>{
  const [a,b]=examples.expand
  const index=' CREATE INDEX IX ON dbo.Customer(Id) INCLUDE(Name);'
  assert.equal(compare(a+index,b+index).basic,'')
  assert.match(compare(a+index,b+index,{dependencies:true}).basic,/DROP INDEX.*ALTER COLUMN.*CREATE NONCLUSTERED/s)
  assert.equal(compare(a+index,b,{dropIndex:true}).basic,'')
  const drop='CREATE TABLE dbo.Customer(Id int NOT NULL)'
  const approval={dropColumn:true,referencesReviewed:true}
  assert.equal(compare(a,drop,approval).basic,'')
  assert.match(compare(a,drop,{...approval,completeColumns:true}).basic,/IS NOT NULL.*DROP COLUMN/s)
  assert.equal(compare(...examples.rename,{renames:demoOptions.rename.renames}).basic,'')
  assert.match(compare(...examples.rename,demoOptions.rename).basic,/sp_rename/)
  const legacy=examples.keys.map(q=>q.replace('NOT NULL CONSTRAINT PK_Invoice PRIMARY KEY NONCLUSTERED','PRIMARY KEY').replace('Total int','Total decimal(12,2)'))
  assert.equal(compare(...legacy,{dependencies:true}).basic,'')
})
