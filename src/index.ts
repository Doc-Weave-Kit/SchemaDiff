export type {Options,Result,Config,SqlObject,Step,Difference,Snapshot} from './dialects/sqlserver/model.js'
export type {Diagnostic,Span,Change,DatabaseDialect,Status} from './core/model.js'
import {createEngine} from './core/engine.js'
import {SQLServerDialect} from './dialects/sqlserver/index.js'
export const dialect=SQLServerDialect
export const {compare}=createEngine([dialect])
