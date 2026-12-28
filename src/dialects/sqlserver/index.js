import {parse,key} from './parser.js'
import {normalize,scope,compare,validate} from './compare.js'
import {plan} from './plan.js'
const readOnly={recognized:true,comparable:true,migratable:false,liveVerified:false}
export const SQLServerDialect={
  id:'sqlserver',displayName:'SQL Server',versions:[2019,2022],
  defaults:{schema:'dbo',names:'exact',version:2022,database:'',collation:'',rerun:true,full:false,
    strictOrder:false,completeColumns:false,completeIndexes:false,completeConstraints:false},
  capabilities:Object.fromEntries(['column','table','constraint','index','partition','expand'].map(k=>[k,readOnly])),
  parse,key,normalize,scope,compare,validate,plan,render:()=>({})
}
