import {test} from 'node:test'
import assert from 'node:assert/strict'
import {lex,statements} from '../../dist/dialects/sqlserver/lexer.js'
test('nested comments, escaped names, Unicode and numeric spans',()=>{
  const t=lex("/* outer /*inner*/ */\r\n [a]]b] \"x\"\"y\" N'北''京;\nGO' .5E-3 0x1FF")
  assert.deepEqual(t.map(x=>x.value),['a]b','x"y',"北'京;\nGO",'.5E-3','0x1FF'])
  assert.deepEqual([t[0].span.line,t[0].span.column,t[3].span.line],[2,2,3])
})
test('batch boundaries and no-semicolon ALTER',()=>{
  assert.equal(statements(lex("USE a\nGO -- x\nSET ANSI_NULLS ON\nCREATE TABLE [GO](x int) ALTER TABLE t ALTER COLUMN x bit; SELECT 'GO';")).length,5)
  for(const s of ["'","/*","[",":r file",'GO 2','('.repeat(65),'$(var)',')','('.repeat(4)]) assert.throws(()=>statements(lex(s)))
})
