import test from 'node:test'
import assert from 'node:assert/strict'
import {createEngine} from '../../dist/core/engine.js'
import {order} from '../../dist/core/graph.js'
import {readFileSync} from 'node:fs'
const fake = {
  id:'test', defaults:{}, capabilities:{}, key:JSON.stringify,
  parse:text => ({objects:text.split(' ').filter(Boolean).map(key=>({path:[key]})),diagnostics:[]}),
  normalize:s=>s, validate:()=>[], scope:()=>()=>true, compare:()=>({status:'unchanged',changes:[]}),
  plan:diff=>diff.filter(d=>d.status!=='unchanged').map(d=>({...d,blockers:[],depends:[]})),
  render:()=>({migration:'not verified'})
}
test('fixture adapter, no dialect defaults in core',()=>{
  for (const [a,b,want] of JSON.parse(readFileSync('tests/fixtures/fake.json'))) {
    const r=createEngine([fake]).compare(a,b)
    assert.deepEqual(r.diff.map(d=>d.status),want)
    assert.equal(r.migration,'')
  }
  assert.throws(()=>createEngine([fake,fake]))
  assert.throws(()=>createEngine([fake]).compare('','',{dialect:'other'}))
  assert.throws(()=>createEngine([fake]).compare('','',{},AbortSignal.abort()),/abort/i)
})
test('acyclic order, strongly connected groups, no recursion',()=>{
  const step=(id,...depends)=>({id,depends,blockers:[]})
  const sorted=order([step('b','c'),step('c','b'),step('a','b'),step('d','a')])
  assert.deepEqual(sorted.map(s=>s.id),['b','c','a','d'])
  assert.deepEqual(sorted.map(s=>s.blockers.length),[1,1,0,0])
  assert.equal(order(Array.from({length:15000},(_,i)=>step(String(i),...(i?[String(i-1)]:[])))).length,15000)
})
