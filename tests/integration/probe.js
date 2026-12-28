import {compare,dialect} from '../../src/index.js'
import {recipe,scripts} from '../../src/dialects/sqlserver/catalog.js'
export const current='CREATE TABLE dbo.A (id int NOT NULL, v varchar(100) NULL); CREATE TABLE dbo.B (w nvarchar(20) NULL);'
export const target='CREATE TABLE dbo.A (id int NOT NULL, v varchar(200) NULL, x int NULL); CREATE TABLE dbo.B (w nvarchar(40) NOT NULL); CREATE TABLE dbo.C (c bigint NOT NULL);'
export const settings={database:'Trial',maintenance:true,confirmDatabase:true,completeColumns:true,completeIndexes:true,completeConstraints:true,collation:'Latin1_General_100_BIN2'}
export function trial(a=current,b=target,options={}){
  const r=compare(a,b,{...settings,...options})
  if (r.incomplete)throw Error(JSON.stringify(r.diagnostics))
  const read=(s,side)=>dialect.normalize(dialect.parse(s,side,r.config),r.config)
  const groups=recipe(r.steps,{current:read(a,'current'),target:read(b,'target')},r.config)
  return groups?scripts(groups,r.config):null
}
