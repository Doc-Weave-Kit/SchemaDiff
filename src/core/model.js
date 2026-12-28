/** @typedef {{side:string,line:number,column:number,offset:number,end:number}} Span */
/** @typedef {{kind:string,path:string[],native:Record<string,any>,span?:Span,refs:string[][],raw?:string}} SchemaObject */
/** @typedef {{code:string,severity:string,message:string,span?:Span,remedy:string}} Diagnostic */
/** @typedef {{objects:SchemaObject[],diagnostics:Diagnostic[],context:object}} Snapshot */
/** @typedef {{current:Snapshot,target:Snapshot}} Pair */
/** @typedef {{id:string,status:string,before:SchemaObject|null,after:SchemaObject|null,changes:object[]}} Difference */
/** @typedef {{id:string,depends:string[],group:string,before:SchemaObject|null,after:SchemaObject|null,risk:string,blockers:string[],feature:string}} Step */
/** @typedef {{recognized:boolean,comparable:boolean,migratable:boolean,liveVerified:boolean}} Capability */
/** @typedef {{
 * id:string,displayName:string,defaults:Record<string,any>,capabilities:Record<string,Capability>,
 * parse:(text:string,side:string,options:any)=>Snapshot,
 * normalize:(snapshot:Snapshot,options:any)=>Snapshot,
 * key:(path:string[],options:any)=>string,
 * compare:(before:SchemaObject,after:SchemaObject,options:any)=>{status:string,changes:object[]},
 * scope:(pair:Pair,options:any)=>(obj:SchemaObject)=>boolean,
 * validate:(pair:Pair,options:any)=>Diagnostic[],
 * plan:(diff:Difference[],pair:Pair,options:any)=>Step[],
 * render:(steps:Step[],pair:Pair,options:any)=>{preflight?:string,verify?:string,migration?:string}
 * }} DatabaseDialect */
export const UNKNOWN = Object.freeze({ state: 'unknown' })
export const stable = (a,b) => a < b ? -1 : a > b ? 1 : 0
export function canonical(value) {
  return JSON.stringify(value, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v)
}
