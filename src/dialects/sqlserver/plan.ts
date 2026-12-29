import type {Config,Pair,Difference,Step,Kind,SqlObject} from './model.js'
import {key} from './parser.js'
import {canonical} from '../../core/model.js'

export const complete=(o:Config)=>o.completeColumns && o.completeConstraints && o.completeIndexes
const completeness:Partial<Record<Kind,keyof Config>>={column:'completeColumns',constraint:'completeConstraints',index:'completeIndexes'}
export function feature(d:Difference){
  const a=d.before?.native,b=d.after?.native,kind=(d.after||d.before)!.kind
  if(d.status==='added')return 'add-'+kind
  if(d.status==='removed')return 'drop-'+kind
  if(kind==='column' && a?.type && b?.type){
    if(['varchar','nvarchar'].includes(a.type.name) && b.type.length!==undefined && a.type.length!==undefined && typeof b.type.length==='number' && typeof a.type.length==='number' && b.type.length>a.type.length &&
        d.changes.every(x=>['type.bytes','type.length','nullable'].includes(x.property)))return 'expand'
    if(d.changes.length===1 && d.changes[0].property==='nullable')return 'nullability'
    if(d.changes.some(x=>x.property==='index'||x.property.startsWith('identity')||x.property==='computed'))return 'rebuild'
    return 'convert'
  }
  return 'change-'+kind
}
export function plan(diff:Difference[],_pair:Pair,o:Config):Step[]{
  const shapes=new Map<string,string[]>()
  for(const d of diff){
    for(const x of [d.before,d.after]){
      if(x?.kind!=='column')continue
      const id=key(x.path.slice(0,2),o)
      if(!shapes.has(id))shapes.set(id,[])
      shapes.get(id)!.push(canonical([x.path[3],x.native]))
    }
  }
  for(const columns of shapes.values())columns.sort()
  const changed=diff.filter(d=>d.status!=='unchanged')
  const ids=new Set(changed.map(d=>d.id))
  const incoming=new Map<string,string[]>(),removed=new Map<string,string[][]>()
  for(const d of diff){
    for(const path of d.before?.refs||[]){
      const id=key(path,o)
      if(!incoming.has(id))incoming.set(id,[])
      incoming.get(id)!.push(d.id)
    }
    if(d.status==='removed'){
      const candidate=signature(d.before!,o,shapes)
      if(!removed.has(candidate))removed.set(candidate,[])
      removed.get(candidate)!.push(d.before!.path)
    }
  }
  return changed.map(d=>{
    const obj=(d.after||d.before)!,group=key(obj.path.slice(0,2),o),blockers:string[]=[]
    const f=feature(d)
    const depends=d.after?obj.refs.map(p=>key(p,o)):(incoming.get(d.id)||[])
    if(d.status==='removed'){
      const required=completeness[obj.kind]
      if(required && !o[required])blockers.push('INCOMPLETE_EXPORT')
      if(!o[('drop'+obj.kind[0].toUpperCase()+obj.kind.slice(1)) as keyof Config])blockers.push('DROP_DISABLED')
    }
    if(d.status==='unknown')blockers.push('UNKNOWN_DEFINITION')
    if(f==='rebuild'&&!o.rebuild)blockers.push('REBUILD_DISABLED')
    if(f==='convert'&&!o.convert)blockers.push('CONVERSION_DISABLED')
    if(incoming.has(d.id) && d.before && !o.dependencies)blockers.push('DEPENDENCIES')
    if(f==='add-column' && !obj.native.nullable && !ids.has(group))blockers.push('BACKFILL_REVIEW')
    const risk=d.status==='removed'||f==='convert'?'destructive':f==='expand'||f==='rebuild'||obj.kind==='index'?'locking':
      ['constraint','column'].includes(obj.kind)?'data-check':d.status==='added'?'additive':'manual'
    const candidates=d.status==='added'?removed.get(signature(obj,o,shapes)):null
    return {id:d.id,group,feature:f,risk,blockers,depends:depends.filter(id=>ids.has(id)).sort(),
      before:d.before,after:d.after,precondition:d.before?'OLD':'ABSENT',postcondition:d.after?'TARGET':'ABSENT',
      possibleRename:candidates?.length===1?candidates[0]:null}
  })
}
function signature(obj:SqlObject,o:Config,shapes:Map<string,string[]>){
  return canonical([obj.kind,obj.kind==='table'?shapes.get(key(obj.path,o)):key(obj.path.slice(0,2),o),obj.native])
}
