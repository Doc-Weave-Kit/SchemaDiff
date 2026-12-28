import {compare} from '../../dist/index.js'
export const current='CREATE TABLE dbo.A (id int NOT NULL, v varchar(100) NULL); CREATE TABLE dbo.B (w nvarchar(20) NULL);'
export const target='CREATE TABLE dbo.A (id int NOT NULL, v varchar(200) NULL, x int NULL); CREATE TABLE dbo.B (w nvarchar(40) NOT NULL); CREATE TABLE dbo.C (c bigint NOT NULL);'
export const settings={database:'Trial',maintenance:true,confirmDatabase:true,completeColumns:true,completeIndexes:true,completeConstraints:true,collation:'Latin1_General_100_BIN2'}
export function trial(a=current,b=target,options={}){
  const r=compare(a,b,{...settings,...options})
  return r.migration ? {migration:r.migration,verify:r.verify,preflight:r.preflight} : null
}
