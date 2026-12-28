import { createEngine } from './core/engine.js';
import { SQLServerDialect } from './dialects/sqlserver/index.js';
export const dialect = SQLServerDialect;
export const { compare } = createEngine([dialect]);
