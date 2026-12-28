import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {compare} from '../../dist/index.js'
import {order} from '../../dist/core/graph.js'

// Independent transitive closure, exhaustive over all directed edges on three
// vertices. Compare graph membership and cross-component order against DFS.
test('every three-node graph has the expected cycles and prerequisite order',()=>{
  for(let mask=0;mask<512;mask++){
    const ids=['A','B','C']
    const path=ids.map((_,i)=>ids.map((_,j)=>Boolean(mask & (1<<(i*3+j)))))
    const input=ids.map((id,i)=>({id,depends:ids.filter((_,j)=>path[i][j]),blockers:[]}))
    for(let k=0;k<3;k++)for(let i=0;i<3;i++)for(let j=0;j<3;j++)
      path[i][j] ||= path[i][k]&&path[k][j]
    const actual=order(input)
    assert.equal(new Set(actual.map(s=>s.id)).size,3)
    const rank=ids.map(id=>actual.findIndex(x=>x.id===id))
    for(let i=0;i<3;i++){
      assert.equal(actual[rank[i]].blockers.includes('DEPENDENCY_CYCLE'),path[i][i])
      for(let j=0;j<3;j++)if(path[i][j]&&!path[j][i])assert.ok(rank[j]<rank[i])
    }
  }
})

const opts={database:'Acceptance',confirmDatabase:true,maintenance:true,collation:'Latin1_General_100_BIN2',
  completeColumns:true,completeIndexes:true,completeConstraints:true}
test('public FK edges cover both ordered key pairs and the unique key owner',()=>{
  const p='CREATE TABLE Root(a int NOT NULL,b int NOT NULL,CONSTRAINT PK_Root PRIMARY KEY NONCLUSTERED (a,b));'
  const c='CREATE TABLE Child(i int NOT NULL,j int NULL);'
  const add='ALTER TABLE Child ADD CONSTRAINT FK_C FOREIGN KEY(i,j) REFERENCES Root(a,b);'
  const r=compare(p+c,c+p+add,opts)
  assert.ok(r.migration)
  const actual=r.contexts.target.edges.filter(x=>x.kind==='FK').map(x=>x.to.join('.')).sort()
  assert.deepEqual(actual,['dbo.Child','dbo.Child.column.i','dbo.Child.column.j',
    'dbo.Root','dbo.Root.column.a','dbo.Root.column.b','dbo.Root.constraint.PK_Root'])
  for(const target of [c+add,c+p+add.replace('Root(a,b)','Root(b,a)'),c+p+add.replace('i,j','i,k')])
    assert.equal(compare(p+c,target,opts).migration,'')
})
test('reject injected identifiers, preserve data literals only as non-executable input',()=>{
  const sql='CREATE TABLE dbo.A(v int NULL);'
  const b=sql.replace('int','bigint')
  const options={...opts,convert:true}
  for(const id of ["weird';EXEC payload;--",'x]];DROP TABLE x;--','\u202equery','<svg onload=alert(1)>','n\nGO\n']){
    const tpl=t=>t.replace('dbo.A','dbo.['+id+']')
    assert.equal(compare(tpl(sql),tpl(b),options).migration,'')
  }
  const expected=compare(sql,b,options).migration
  assert.ok(expected)
  assert.equal(compare("INSERT x VALUES (N'GO; EXEC payload');"+sql,b,options).migration,expected)
  for(const q of ['IF 1=1 DROP TABLE A','EXEC(@sql)','SELECT * INTO D FROM A','GO 2',':r unsafe.sql']){
    const r=compare(sql,b+'\n'+q,options)
    assert.ok(r.incomplete)
    assert.equal(r.migration+r.verify+r.preflight,'')
  }
  const page=readFileSync('src/index.html','utf8')
  for(const directive of ["default-src 'none'","connect-src 'none'","worker-src 'self'","form-action 'none'"])
    assert.ok(page.includes(directive))
})
