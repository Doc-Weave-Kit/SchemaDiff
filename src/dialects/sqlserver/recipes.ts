import type {Config, Key, Native, Snapshot, SqlType, Storage} from './model.js'

// Only columns admitted by the heap validator can enter an executable plan.
export interface Column extends Native {
  type:SqlType
  nullable:boolean
  collation?:string
}
export type Columns = Map<string,Column>
export type Quote = (value:string)=>string
export type Equal = (field:string,value:string)=>string
export type Safe = (value:unknown)=>value is string
export interface Names {quote:Quote; safe:Safe}
export interface Helpers extends Names {
  heaps:(snapshot:Pick<Snapshot,'objects'>,options:Config)=>Map<string,Columns>|null
}
interface Action {
  ddl:(table:string)=>string
  check?:(table:string)=>string
}
export interface Default extends Action {
  kind:'D'
  column:string
  name:string|null
  value:string
}
export interface RowIndex extends Action {
  kind:'PK'|'UQ'|'IX'
  name:string
  unique:boolean
  keys:Key[]
  include:string[]
  filter:string
  opts:Record<string,string>
}
interface Check extends Action {
  kind:'CK'
  name:string
  col:string
  sql:string
  expected:string
}
interface ForeignKey extends Action {
  kind:'FK'
  name:string
  parent:string
  local:string[]
  remote:string[]
  key?:string
}
export type Extra = (Default|RowIndex|Check|ForeignKey) & {
  id:string
  shape:string
  refs:string[][]
}
export interface Operation {
  kind:'ADD'|'ALTER COLUMN'
  k:string
  n:Column
  check?:boolean
  narrower?:boolean
  integerChange?:boolean
  decimalChange?:boolean
  original?:SqlType
}
export interface Physical {
  name:string
  keys:string[]
  order:string[]
  clustered:boolean
  part?:string
  storage:Storage
  scheme?:Native
  fn?:Native
  boundaries:number[]
  modes:number[]
  ddl:string
}
export type Review = {ddl:string} & (
  | {kind:'schema'|'drop-table'}
  | {kind:'drop-column'; k:string}
  | {kind:'rename-column'|'rename-table'; dest:string}
)
interface BaseGroup {
  name:string
  table:string
  old?:Columns|null
  ops:Operation[]
  before:Extra[]
  after:Extra[]
  incoming:{name:string;source:string}[]
  removal:Extra[]
  addition:Extra[]
  backfill?:Extra & Default & {name:string}
  physical?:Physical
}
export interface TableGroup extends BaseGroup {columns:Columns; review?:never}
export interface ReviewedGroup extends BaseGroup {columns:Columns|null; review:Review}
export type Group = TableGroup|ReviewedGroup
export interface Predicates {
  state:(group:Group,columns:Columns|null|undefined,options:Config)=>string
  literal:Quote
  eq:Equal
}
