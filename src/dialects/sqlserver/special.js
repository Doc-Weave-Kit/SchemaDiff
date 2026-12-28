// Special definitions stay available for inspection but cannot be partially
// interpreted as ordinary rowstore input. Preserve their token streams.
import {expression} from './grammar.js'
export function special(part){
  const [a,b,c]=part.map(t=>t.kw)
  if(a==='ALTER' && b==='PARTITION')return 'PARTITION_MOVEMENT'
  if(a==='CREATE' && ['TRIGGER','FUNCTION','PROCEDURE','PROC','VIEW'].includes(b))return 'EXTERNAL_DEPENDENCY'
  if(a==='CREATE' && ['XML','SPATIAL','FULLTEXT','PRIMARY'].includes(b))return 'SPECIAL_INDEX'
  if(a==='CREATE' && b==='EXTERNAL' && c==='TABLE')return 'EXTERNAL_TABLE'
  if(!['CREATE','ALTER'].includes(a)||b!=='TABLE')return null
  const flags=new Set(part.map(t=>t.kw))
  if(flags.has('SYSTEM_VERSIONING')||flags.has('PERIOD'))return 'TEMPORAL'
  if(flags.has('LEDGER'))return 'LEDGER'
  if(flags.has('MEMORY_OPTIMIZED')||flags.has('DURABILITY'))return 'MEMORY_OPTIMIZED'
  if(flags.has('NODE')||flags.has('EDGE'))return 'GRAPH'
  if(flags.has('FILETABLE'))return 'FILETABLE'
  if(flags.has('SWITCH'))return 'PARTITION_MOVEMENT'
  if(flags.has('COLUMN_SET'))return 'COLUMN_SET'
  return null
}
export function preserveSpecial(part,kind,span){
  return {kind,span,tokens:expression(part)}
}
