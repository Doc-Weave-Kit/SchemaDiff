import {releaseCases} from "./release.js"
import {readFileSync} from 'node:fs'
import {dialect} from '../../dist/index.js'
import {examples} from '../../dist/ui/examples.js'
const inputs=[...new Set([
  readFileSync('tests/fixtures/sqlserver/export.sql','utf8'),
  ...Object.values(examples).flat(),
  "CREATE TABLE [a]]b] ([x] nvarchar(10) NULL DEFAULT (N'O''Brien'));",
  'CREATE TABLE Broken (id int NOT NULL',
  'CREATE TABLE Broken (x int NULL,, y int NULL)',
  'CREATE TABLE Bad (x varchar(10) NULL'
])]
const sourceCases=[2019,2022].flatMap(version=>inputs.map(sql=>{
  const snapshot=dialect.parse(sql,'target',{...dialect.defaults,version})
  return {version,sql,accepted:!snapshot.diagnostics.some(d=>d.severity==='error')}
}))
console.log(JSON.stringify([...sourceCases,...releaseCases()]))
