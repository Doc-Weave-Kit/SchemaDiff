# SchemaDiff

[打开在线预览](https://doc-weave-kit.github.io/SchemaDiff/) · [English](README.md) · [功能范围](docs/coverage.md)

V1 仅支持 SQL Server。浏览器在本地解析 SSMS 导出的表结构、比较语义差异并生成迁移计划。当前为预览版。

## 两种 SQL 输出

选择 **加载模拟示例 → 扩展字段长度 → 迁移 SQL**，默认显示 **基础 SQL**。可以直接复制或下载以下语句，文件内附审查提示。

```sql
ALTER TABLE [dbo].[Customer] ALTER COLUMN [Name] VARCHAR(200) NULL;
```

**基础 SQL 仅供审查**。普通扩长不要求填写部署库、确认二进制排序规则、完整导出或维护窗口。它无法核实线上结构、隐藏依赖或实际运行条件，也不提供事务、回滚或重复执行保护。缩短字段、转换 MAX 和修改 DECIMAL 精度或小数位数仍需授权。缺失对象、歧义、未经授权的风险和不支持的变更都会阻止整份 SQL 导出。

**受保护 SQL · 高级** 保留原有部署检查。加载支持的模拟示例后，可点击“配置模拟示例”，在站内弹窗中确认模拟数据库 `SchemaDiff_Demo`、部署条件及必要的额外授权。修改输入或选项会清除模拟状态和旧结果。自行粘贴相同文本不会开启模拟功能。

API 中 `result.basic` 为审查文本，`result.migration` 和 `result.blocked` 对应受保护脚本。通过 `incomplete`、`steps` 和 `diagnostics` 区分无需迁移和生成被阻止。

## 使用

1. 左侧粘贴当前结构，右侧粘贴目标结构，也可以导入 UTF-8 或带 BOM 的 UTF-16 文件。首次试用可选择“加载模拟示例 → 扩展字段长度”。Ctrl / ⌘ + Enter 开始比较，Esc 取消。
2. 如需受保护 SQL，在“比较与安全设置”填写部署数据库、版本、实际排序规则和默认架构。不同导出库名需要明确确认映射关系。默认精确匹配名称，忽略列顺序。ASCII 大小写折叠和严格列顺序仅供比较。
3. 默认只比较目标中出现的表。只有当前脚本包含的表不会被自动删除。没有确认完整导出的类别，缺项按未知处理。完整模式需要指定架构并确认列、约束、索引均完整。只有在完整 dbo 范围内，才可能生成删除唯一空表的脚本。
4. 点击诊断返回源位置。查看差异、依赖、风险和阻止原因。手动映射示例为 `dbo.T.Old -> dbo.T.New`，多项用逗号分隔。执行重命名仅允许一条映射，要求其他定义完全一致，并单独授权重命名、确认外部引用已检查。
5. 确认目标数据库、导出完整性和独占维护窗口后，受支持的场景可导出预检查、受保护迁移和验证 SQL。计划和 JSON 报告可单独查看。修改输入会清空原结果并重置确认。

## 适用范围

测试环境为 SQL Server 2019 CU28 和 2022 CU16 Developer。生成受保护脚本要求使用 dbo、Latin1_General_100_BIN2、简单 ASCII 标识符和明确的可空性。常规操作面向 PRIMARY 上的普通堆表。详见[覆盖矩阵](docs/coverage.md)和[验证记录](docs/verification.md)。

- **列与数据。** 支持有限的建表、添加可空列、扩展长度、可空性调整，以及保留原有整数标识列。显式允许转换后，检查 int 与 bigint 范围、varchar 与 nvarchar 同类型的字节长度（含 MAX、尾随空格），以及 decimal 溢出和舍入。不会自动截断。
- **非空列回填。** 在没有索引和约束的现有堆表上，只新增一个带具名整数常量默认值的非空整数列，例如 `Flag int NOT NULL CONSTRAINT DF_Flag DEFAULT (7)`。核实所有历史行和后续插入都适用该默认值，再授权回填。重复运行不会覆盖用户后续修改。
- **约束和索引。** 支持部分具名与匿名整数默认值、简单 CHECK、非聚集主键与唯一约束、引用现有唯一键的复合外键、非聚集行存索引及简单 NULL 过滤条件。替换和删除需要分别授权。
- **列存储。** 可在结构不变的堆表上显式创建 CCI 或 NCCI。支持部分按整数分区且映射到 PRIMARY 的对齐 CCI、分区归档压缩和 2022 有序 CCI。分区拆分、迁移和自动重建整表仍需人工处理。
- **删除与重命名。** 删除列要求整列都是 NULL。删除表要求表内无行，且完整 dbo 范围内没有其他用户表，须同时授权删除表和列。重命名示例使用 `dbo.Customer.Name -> dbo.Customer.FullName`。编辑映射会重置相关授权。

生产使用前必须备份并演练恢复，在预发布环境验证，安排维护窗口。检查可能引发表扫描、锁等待和日志增长。请使用独立会话，先核查权限和外部依赖，失败后查明原因，禁止盲目重试。详见[部署清单](docs/safety.md)。

## 开发与隐私

浏览器通过模块 Worker 处理，不连接数据库，不上传脚本。仅在本地保存语言与主题偏好。下载文件、JSON、剪贴板和浏览器会话恢复可能包含敏感内容。使用后清空编辑器。

使用 Node 22+。先运行 `npm ci` 安装唯一的开发依赖 TypeScript 5.9.3。执行 `npm run check` 严格检查所有源码，并单独检查 Worker 环境。`npm test` 会先编译，再检查生成的类型声明和运行测试。修改源码后可单独执行 `npm run build`。

源码入口为 `src/index.ts`，编译后在 JavaScript 和 TypeScript 中均从 `./dist/index.js` 导入 `compare`。TypeScript 自动读取同目录的 `index.d.ts`，可直接使用 `Options`、`Result`、`Difference` 和 `Step` 等类型。

运行 `python -m http.server 8123 --bind 127.0.0.1 --directory dist` 后即可在本机离线使用。Docker 集成测试命令为 `bash scripts/integration.sh 2019` 和 `bash scripts/integration.sh 2022`，仅用于隔离的临时测试环境。通过检查后，将 `dist/` 中的 HTML、CSS、SVG 和 JavaScript 按原目录结构发布到 `gh-pages` 根目录，保留 `.nojekyll`。扩展适配器请参考[架构约定](docs/architecture.md)。许可证为 Apache-2.0。
