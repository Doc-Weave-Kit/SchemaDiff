import {parse,key} from './parser.js'
import {normalize,scope,compare,validate} from './compare.js'
import {plan} from './plan.js'
import {recipe,scripts} from './catalog.js'

const readOnly={recognized:true,comparable:true,migratable:false,liveVerified:false}
const heap={...readOnly,migratable:true,liveVerified:true}
export const SQLServerDialect={
  id:'sqlserver',displayName:'SQL Server',versions:[2019,2022],
  defaults:{schema:'dbo',names:'exact',version:2022,database:'',collation:'',rerun:true,full:false,
    strictOrder:false,completeColumns:false,completeIndexes:false,completeConstraints:false},
  capabilities:{
    column:readOnly,table:readOnly,constraint:readOnly,index:readOnly,partition:readOnly,
    expand:heap,nullability:heap,'add-column':heap,'add-table':heap
  },
  parse,key,normalize,scope,compare,validate,
  plan(diff,pair,o){
    const steps=plan(diff,pair,o)
    if(!recipe(steps,pair,o))for(const s of steps){
      if(!o.database||!o.confirmDatabase)s.blockers.push('CONFIRM_DATABASE')
      if(!o.maintenance)s.blockers.push('MAINTENANCE_REQUIRED')
      if(!o.completeColumns||!o.completeConstraints||!o.completeIndexes)s.blockers.push('EXPORT_CONFIRMATION')
      s.blockers.push('RECIPE_UNAVAILABLE')
    }
    return steps
  },
  render(steps,pair,o){
    if(steps.some(s=>s.blockers.length))return {}
    const groups=recipe(steps,pair,o)
    return groups?scripts(groups,o):{}
  }
}
