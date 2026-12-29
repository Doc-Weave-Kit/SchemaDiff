import type {Translation} from '../core/model.js'

export const remedies:Record<string,Translation>={
  CONFIRM_DATABASE:['Enter and verify the deployment database (letters, digits and underscores, 128 characters maximum).','填写并确认部署数据库名（仅英文字母、数字和下划线，最长 128 个字符）。'],
  BINARY_COLLATION:['Verify that the deployment database uses Latin1_General_100_BIN2 and enter that collation.','核实部署库使用 Latin1_General_100_BIN2，并填写此排序规则。'],
  MAINTENANCE_REQUIRED:['Confirm an isolated maintenance window with no other writers.','安排并确认独占维护窗口，暂停其他写入。'],
  EXPORT_CONFIRMATION:['Confirm complete exports of columns, indexes and constraints separately.','分别确认列、索引和约束均已完整导出。'],
  INCOMPLETE_EXPORT:['An absent object could be missing from the export. Confirm the relevant category before requesting a removal.','导出内容可能缺失。仅在确认对应类别完整后，才能申请删除。'],
  DROP_DISABLED:['Review data and references before enabling the specific drop permission. For a rename, supply a mapping instead.','删除前核查数据及引用，并单独授权对应删除操作。若为重命名，请填写映射。'],
  DEPENDENCIES:['Inspect dependent objects and approve dependency replacement. Only supported named dependencies can be rebuilt.','核查依赖后授权重建依赖。仅支持重建部分具名对象。'],
  CONVERSION_DISABLED:['Review the target size, range and precision, then allow reviewed conversions. No values will be truncated automatically.','核实目标长度、范围及精度后，授权已审查的转换。不会自动截断数据。'],
  UNSUPPORTED_CONVERSION:['Type family or collation changes require a manual conversion plan.','跨类型或变更排序规则需要手动设计转换方案。'],
  COLUMNSTORE_DISABLED:['Review storage, partition alignment, locks and space, then allow aligned columnstore creation.','核查存储、分区对齐、锁和空间后，授权创建对齐的列存储索引。'],
  POSSIBLE_RENAME:['Possible rename. Supply an explicit old → new mapping, allow one rename and review external references.','可能是重命名。请填写旧名到新名的映射，授权一次重命名并核查外部引用。'],
  MANUAL_RENAME:['Use one exact mapping with no other changes. Approve renaming and check external references.','只填写一组精确映射，不要混合其他变更。授权重命名并核查外部引用。'],
  EXTERNAL_REFERENCE_REVIEW:['Check outside references and acknowledge the review.','核查外部引用并确认。'],
  BACKFILL_REVIEW:['Review existing rows. Only an isolated integer addition with an approved named literal default supports backfill.','先检查存量行。仅支持单独新增整数列并明确授权使用具名常量默认值回填。'],
  MATCH_POLICY:['Use exact names, dbo, and default matching and ordering rules for SQL generation.','生成 SQL 需使用精确名称、dbo 和默认的匹配及顺序设置。'],
  PARTIAL_PLAN:['Subset export is unavailable. Review the entire declared scope.','不支持导出子集。请审查声明范围内的完整计划。'],
  GUARDED_SHAPE:['The guarded catalog checks do not cover this identifier, collation or table shape. Review the coverage matrix.','受保护脚本无法验证此标识符、排序规则或表结构，请查阅覆盖范围。'],
  REBUILD_DISABLED:['Table rebuilds require a manual data-preservation plan.','重建表需要手动设计数据保留方案。'],
  MANUAL_ONLY:['Unsupported operation. Plan the change manually and validate dependencies and recovery.','该操作需要人工处理，请手动制定变更方案并验证依赖和恢复流程。'],
  RECIPE_UNAVAILABLE:['No supported recipe for this combination. Check types, keys, storage and dependencies against Coverage and plan manually.','此组合没有受支持的方案。请对照覆盖范围检查类型、键、存储及依赖，手动制定方案。'],
  INCOMPLETE_COMPARISON:['Resolve missing definitions and diagnostics before generating SQL.','请先补齐定义并解决诊断问题。'],
  DEPENDENCY_CYCLE:['Resolve the dependency cycle manually.','请手动解决循环依赖。'],
  UNKNOWN_DEFINITION:['Supply an explicit, unambiguous definition.','请补充明确无歧义的定义。']
}
