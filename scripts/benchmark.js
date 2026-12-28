// Run with a bounded V8 heap. Measure complete semantic comparison and
// materialization, including references, after reversing declaration order.
import assert from 'node:assert/strict'
import {compare} from '../dist/index.js'
const count=2500
const tables=Array.from({length:count},(_,i)=>
  'CREATE TABLE [dbo].[Ledger'+i+'] ([id] int NOT NULL,[name] nvarchar(40) NULL,[amount] decimal(15,4) NULL);\nGO\n'+
  'CREATE INDEX [IX_Amount] ON [dbo].[Ledger'+i+'] ([amount] DESC) INCLUDE ([name]);\nGO\n')
const current=tables.join(''),target=tables.reverse().join('').replace('nvarchar(40)','nvarchar(80)')
const start=performance.now()
const result=compare(current,target,{collation:'Latin1_General_100_BIN2'})
assert.equal(result.incomplete,false)
assert.equal(result.diff.length,count*5)
assert.equal(result.steps.length,1)
assert.equal(result.steps[0].feature,'expand')
assert.equal(result.migration,'')
const report=JSON.stringify(result).length
const ms=Math.round(performance.now()-start)
console.log({node:process.version,tables:count,perEditor:current.length,report,ms,peakRSSKiB:process.resourceUsage().maxRSS})
assert.ok(ms<20000,'Comparison exceeded the browser timeout')
