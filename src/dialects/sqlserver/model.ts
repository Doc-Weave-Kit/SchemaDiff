import type * as Core from '../../core/model.js'

export interface Config extends Core.EngineOptions {
  schema:string
  names:'exact' | 'ascii-ci'
  version:2019 | 2022
  database:string
  collation:string
  rerun:boolean
  full:boolean
  schemas?:string[]
  strictOrder:boolean
  completeColumns:boolean
  completeIndexes:boolean
  completeConstraints:boolean
  backfill?:boolean
  confirmDatabase?:boolean
  maintenance?:boolean
  mapDatabases?:boolean
  columnstore?:boolean
  convert?:boolean
  dropTable?:boolean
  dropColumn?:boolean
  dropIndex?:boolean
  dropConstraint?:boolean
  referencesReviewed?:boolean
  allowRename?:boolean
  renames?:string
  dependencies?:boolean
  matchConstraints?:boolean
  matchIndexes?:boolean
  rebuild?:boolean
}
export type Options = Partial<Config>
export interface ParseOptions {
  schema:string
  version?:Config['version']
  aliases?:(path:string[])=>boolean
  nullDefault?:boolean
}
export interface Token {
  kind:'word'|'identifier'|'symbol'|'number'|'string'
  kw:string|null
  value:string
  raw:string
  span:Core.Span
  endLine:number
}
export type Expression = [string,string][]
export type Key = [string,'ASC'|'DESC']
export interface SqlType {
  name:string
  length?:number|'max'
  bytes?:number
  precision?:number
  scale?:number
  collection?:string[]
  document?:boolean
  declared?:string[]
  base?:SqlType
}
export interface Storage {space:string; partition:string[]}
export type Unknown = typeof Core.UNKNOWN
export type Kind = 'schema'|'table'|'column'|'constraint'|'index'|'alias'|'partitionFunction'|'partitionScheme'

// Native properties are accumulated while walking a definition and ALTER clauses.
// Missing properties, explicit nulls and UNKNOWN have different comparison semantics.
export interface Native {
  name?:string|null
  kind?:'PK'|'UQ'|'DEFAULT'|'CHECK'|'FK'
  type?:SqlType
  base?:SqlType
  nullable?:boolean|Unknown
  collation?:string|Unknown
  index?:number
  identity?:{seed:string; increment:string; replication:boolean}
  computed?:Expression
  persisted?:boolean
  columnSet?:boolean
  SPARSE?:boolean
  ROWGUIDCOL?:boolean
  FILESTREAM?:boolean
  mask?:Expression
  encryption?:Expression
  generatedKind?:string
  generated?:string
  hidden?:boolean
  storage?:Storage
  textImage?:string
  filestream?:string
  escalation?:string
  options?:Record<string,string>
  clustered?:boolean
  unique?:boolean
  columnstore?:boolean
  keys?:Key[]|string[]
  include?:string[]
  order?:string[]
  filter?:Expression
  trusted?:boolean
  disabled?:boolean
  replication?:boolean
  expression?:Expression
  column?:string
  columns?:string[]
  reference?:string[]
  remote?:string[]
  delete?:string
  update?:string
  fn?:string
  all?:boolean
  destinations?:string[]
  nextUsed?:string|null
  boundaries?:Expression[]
  parameter?:SqlType
  right?:boolean
  opaque?:string
  definition?:Expression
}
export interface SqlObject extends Core.SchemaObject {
  kind:Kind
  native:Native
  ordinal?:number
  resources?:string[]
  partitionKey?:string[]
}
export interface Edge {from:string[]; to:string[]; kind:string}
export interface Context {
  database:string|null
  settings:Record<string,string>
  unsupported:{
    kind:string
    span:Core.Span
    tokens:Expression
    owner?:string[]|null
    references?:{kind:string;path:string[]}[]
  }[]
  edges?:Edge[]
}
export type Issue = (code:string,message:string,obj:SqlObject)=>void
export type Snapshot = Core.Snapshot<SqlObject,Context>
export type Pair = Core.Pair<SqlObject,Context>
export type Difference = Core.Difference<SqlObject>
export type Step = Core.Step<SqlObject>
export type Result = Core.Result<Config,SqlObject,Context>
export type Dialect = Core.DatabaseDialect<Config,SqlObject,Context>
