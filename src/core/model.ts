export type Side = 'current' | 'target'
export interface Span { side:Side; line:number; column:number; offset:number; end:number }
export interface SchemaObject {
  kind:string
  path:string[]
  native:object
  span?:Span
  identity?:string[]
  refs:string[][]
  raw?:string
}
export interface Diagnostic {
  code:string
  severity:'error' | 'warning' | 'info'
  message:string
  remedy:string
  span?:Span
  path?:string[]
  statement?:string
  excerpt?:string
}
export interface Snapshot<T extends SchemaObject, C> {
  objects:T[]
  diagnostics:Diagnostic[]
  context:C
}
export type Pair<T extends SchemaObject, C> = Record<Side,Snapshot<T,C>>
export interface Change { property:string; old:unknown; new:unknown }
export type Status = 'added' | 'removed' | 'modified' | 'unchanged' | 'unknown'
export interface Comparison { status:Status; changes:Change[] }
export interface Difference<T extends SchemaObject> extends Comparison {
  id:string
  before:T | null
  after:T | null
}
export interface Mapping {
  from:string
  to:string
  source:string[]
  destination:string[]
  refs:string[][]
  definitionChanged:boolean
}
export type Risk = 'additive' | 'locking' | 'manual' | 'destructive' | 'data-check'
export type Translation = [string,string]
export interface Step<T extends SchemaObject> {
  id:string
  before:T | null
  after:T | null
  depends:string[]
  group:string
  risk:Risk
  blockers:string[]
  guardedOnly?:string[]
  feature:string
  precondition:'OLD' | 'ABSENT'
  postcondition:'TARGET' | 'ABSENT'
  rename?:Mapping
  possibleRename?:string[] | null
  review?:Pick<Diagnostic,'code'|'severity'|'path'|'remedy'>
  impact?:Translation
  groupActions?:string[]
}
export function basicBlockers(step:Pick<Step<SchemaObject>,'blockers'|'guardedOnly'>){
  return step.blockers.filter(code=>!step.guardedOnly?.includes(code))
}
export interface Capability {
  recognized:boolean
  comparable:boolean
  migratable:boolean
  liveVerified:boolean
}
export interface EngineOptions { dialect?:string; selected?:string[] }
export interface Scripts { basic:string; preflight:string; verify:string; migration:string }
export interface Result<O,T extends SchemaObject,C> extends Scripts {
  dialect:string
  config:O
  diff:Difference<T>[]
  steps:Step<T>[]
  diagnostics:Diagnostic[]
  incomplete:boolean
  blocked:boolean
  contexts:Record<Side,C>
}
export interface DatabaseDialect<O extends EngineOptions,T extends SchemaObject,C> {
  id:string
  displayName:string
  versions:number[]
  defaults:O
  capabilities:Record<string,Capability>
  parse(text:string,side:Side,options:O):Snapshot<T,C>
  normalize(snapshot:Snapshot<T,C>,options:O):Snapshot<T,C>
  key(path:string[],options:O):string
  compare(before:T,after:T,options:O):Comparison
  scope(pair:Pair<T,C>,options:O):(obj:T)=>boolean
  validate(pair:Pair<T,C>,options:O):Diagnostic[]
  plan(diff:Difference<T>[],pair:Pair<T,C>,options:O):Step<T>[]
  render(steps:Step<T>[],pair:Pair<T,C>,options:O):Partial<Scripts>
}
export const UNKNOWN = Object.freeze({ state: 'unknown' })
export function isUnknown(value:unknown):value is typeof UNKNOWN {
  return !!value && typeof value==='object' && 'state' in value && value.state==='unknown'
}
export const stable = (a:string,b:string) => a < b ? -1 : a > b ? 1 : 0
export function canonical(value:unknown) {
  return JSON.stringify(value, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v)
}
