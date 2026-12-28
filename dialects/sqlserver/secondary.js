// Single additive object on an otherwise unchanged heap. Keep strict option
// defaults here so that accepted input, emitted DDL and predicates stay aligned.
export function secondary(obj,columns,safe,quote){
  const n=obj.native, name=obj.kind==='index'?obj.path[3]:n.name
  if(!safe(name))return null
  if(n.kind==='DEFAULT'){
    const [[kind,value]]=n.expression
    if(!safe(n.column)||!['int','bigint'].includes(columns.get(n.column)?.type.name)||
      kind!=='number'||n.expression.length!==1||!/^(0|[1-9][0-9]{0,8})$/.test(value))return null
    return {kind:'D',name,column:n.column,value,
      ddl:table=>'ALTER TABLE '+table+' ADD CONSTRAINT '+quote(name)+' DEFAULT ('+value+') FOR '+quote(n.column)+';'}
  }
  if(obj.kind!=='index'&&!['PK','UQ'].includes(n.kind))return null
  if(n.clustered||n.columnstore||n.disabled||n.filter||n.options||n.storage||!n.keys?.length||n.keys.length>8)return null
  const unique=!!n.unique||!!n.kind,include=n.include||[]
  const keys=n.keys.map(([k])=>k),names=[...keys,...include]
  if(new Set(names).size!==names.length||names.some(k=>!safe(k)||!columns.has(k)))return null
  if(keys.some(k=>!['bigint','int'].includes(columns.get(k).type.name)))return null
  const keyList=n.keys.map(([k,dir])=>quote(k)+' '+dir).join(', ')
  const clause=n.kind?'ALTER TABLE # ADD CONSTRAINT '+quote(name)+' '+(n.kind==='PK'?'PRIMARY KEY':'UNIQUE')+' NONCLUSTERED':
    (unique?'CREATE UNIQUE':'CREATE')+' NONCLUSTERED INDEX '+quote(name)+' ON #'
  return {kind:n.kind||'IX',name,keys:n.keys,include,unique,
    ddl:table=>clause.replace('#',table)+' ('+keyList+')'+(include.length?' INCLUDE ('+include.map(quote).join(', ')+')':'')+' ON [PRIMARY];',
    check:table=>unique?'IF EXISTS (SELECT 1 FROM '+table+' GROUP BY '+keys.map(quote).join(', ')+
      " HAVING COUNT_BIG(*)>1) THROW 51012, 'Duplicate keys in "+table+"', 1;":''}
}
export function predicates(extra,eq,literal){
  const hasIndex=extra && extra.kind!=='D'
  const hasConstraint=extra && extra.kind!=='IX'
  const checks=[
    '(SELECT COUNT(*) FROM sys.indexes WHERE object_id=t.object_id AND index_id<>0)='+(hasIndex?1:0),
    '(SELECT COUNT(*) FROM sys.objects WHERE parent_object_id=t.object_id)='+(hasConstraint?1:0),
    '(SELECT COUNT(*) FROM sys.stats WHERE object_id=t.object_id AND auto_created=0)='+(hasIndex?1:0)
  ]
  if(extra?.kind==='D'){
    checks.push(`EXISTS (SELECT 1 FROM sys.default_constraints d JOIN sys.columns dc
       ON dc.object_id=d.parent_object_id AND dc.column_id=d.parent_column_id AND dc.default_object_id=d.object_id
       WHERE d.parent_object_id=t.object_id AND d.is_system_named=0 AND ${eq('dc.name',extra.column)}
       AND ${eq('d.name',extra.name)} AND d.definition IN (${literal('('+extra.value+')')},${literal('(('+extra.value+'))')}))`)
  }
  if(hasIndex){
    const n=extra
    const terms=[...n.keys,...n.include.map(k=>[k,null])].map(([name,dir],i)=>
      `EXISTS (SELECT 1 FROM sys.index_columns ic JOIN sys.columns c ON c.object_id=ic.object_id AND c.column_id=ic.column_id
        WHERE ic.object_id=j.object_id AND ic.index_id=j.index_id AND ${eq('c.name',name)}
        AND ic.key_ordinal=${dir?i+1:0} AND ic.is_included_column=${dir?0:1} AND ic.is_descending_key=${dir==='DESC'?1:0})`)
    if(hasConstraint)terms.push(`EXISTS (SELECT 1 FROM sys.key_constraints kc WHERE kc.parent_object_id=t.object_id
      AND kc.unique_index_id=j.index_id AND kc.is_system_named=0 AND kc.type=${literal(n.kind)} AND ${eq('kc.name',n.name)})`)
    checks.push(`EXISTS (SELECT 1 FROM sys.indexes j JOIN sys.stats st ON st.object_id=j.object_id AND st.stats_id=j.index_id
      WHERE j.object_id=t.object_id AND ${eq('j.name',n.name)} AND j.type=2 AND j.is_unique=${+n.unique}
      AND j.is_primary_key=${+(n.kind==='PK')} AND j.is_unique_constraint=${+(n.kind==='UQ')}
      AND j.data_space_id=i.data_space_id AND j.fill_factor IN (0,100) AND j.is_padded=0 AND j.ignore_dup_key=0
      AND j.is_disabled=0 AND j.is_hypothetical=0 AND j.allow_row_locks=1 AND j.allow_page_locks=1
      AND j.has_filter=0 AND j.filter_definition IS NULL AND j.optimize_for_sequential_key=0
      AND st.no_recompute=0 AND st.is_incremental=0
      AND (SELECT COUNT(*) FROM sys.index_columns WHERE object_id=j.object_id AND index_id=j.index_id)=${n.keys.length+n.include.length}
      AND ${terms.join('\n      AND ')})`)
  }
  return checks.join('\n    AND ')
}
