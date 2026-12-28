import {riskNote} from './dependencies.js'
import {reviewMappings} from './review.js'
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
    'drop-index':heap,'drop-constraint':heap,'change-index':heap,'change-constraint':heap,
    expand:heap,nullability:heap,convert:heap,'add-column':heap,'add-table':heap,'add-index':heap,'add-constraint':heap
  },
  parse,key,normalize,scope,compare,
  validate(pair,o){
    return [...validate(pair,o),...reviewMappings(pair,o).diagnostics]
  },
  plan(diff,pair,o){
    const steps=plan(diff,pair,o)
    if(o.renames){
      const {mappings}=reviewMappings(pair,o)
      for(const step of steps){
        const mapping=mappings.find(m=>m.from===step.id||m.to===step.id)
        if(mapping){
          step.rename=mapping
          step.feature='review-rename'
          step.blockers.push('EXTERNAL_REFERENCE_REVIEW')
        }
        step.blockers.push('MANUAL_RENAME')
      }
    }
    for(const s of steps){
      s.impact=riskNote(s)
      if(s.possibleRename)s.review={code:'POSSIBLE_RENAME',severity:'warning',path:s.possibleRename,remedy:'Supply a one-to-one mapping only after checking external references.'}
    }
    const groups=recipe(steps,pair,o)
    if(groups?.some(g=>g.review||[...g.before,...g.after].some(x=>x.filter||Object.keys(x.opts||{}).length)||[...g.columns.values(),...(g.old?.values()||[])].some(n=>n.identity||n.type.name==='decimal'||n.type.length==='max')))
      for(const s of steps)s.blockers.push('AWAITING_MATRIX')
    if(groups){
      for(const s of steps){
        const g=groups.find(x=>x.name===(s.after||s.before).path[1])
        if(g)s.groupActions=[...g.removal.map(x=>'REMOVE '+x.name),...g.ops.map(x=>x.kind+' '+x.k),...g.addition.map(x=>'ADD '+(x.name||x.kind))]
      }
    }
    if(!groups)for(const s of steps){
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
