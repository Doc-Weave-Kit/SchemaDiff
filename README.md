# SchemaDiff

[Open the preview](https://doc-weave-kit.github.io/SchemaDiff/) · [中文](README.zh-CN.md) · [Coverage](docs/coverage.md) · [Architecture](docs/architecture.md)

Compare SQL Server table exports in the browser and review a guarded migration plan. V1 supports SQL Server only. This preview has a narrow, live-tested SQL generator. It cannot validate an entire deployment.

## Try it

1. Select **Synthetic examples → Widen a column**, or paste CURRENT on the left and TARGET on the right. UTF-8 and BOM-marked UTF-16 files are accepted. Compare with Ctrl/⌘ + Enter. Esc cancels a running comparison.
2. Under **Comparison & safety**, set the actual deployment database, SQL Server version, collation and default schema. Confirm a logical mapping only if differing export database names are intentional. Exact identifier matching is the default. ASCII case folding is a comparison-only policy.
3. Partial scope follows TARGET tables. An unlisted CURRENT table stays outside the plan. Unconfirmed omissions are unknown. Full scope requires a comma-separated schema list and complete columns, constraints and indexes. Full scope only permits table removal in the isolated, empty-table case described in the coverage matrix.
4. Review source diagnostics, property changes, risks and dependencies. Click a diagnostic to return to its location. A rename mapping such as `dbo.T.Old -> dbo.T.New` records manual review intent. Separate mappings with commas for review. Executable renaming requires exactly one unchanged definition, a separate authorization and confirmation that external references have been checked.
5. For [eligible definitions](docs/coverage.md), confirm export completeness, the destination database and an isolated maintenance window. Review preflight, migration, verification and JSON separately. Confirmations reset on edits. Review flags cannot enable untested operations.

### Review the new examples

- **Add CHECK constraint** shows a predicate that existing rows must satisfy. Compare the Plan tab with the standalone Preflight SQL.
- **Create aligned CCI** preserves the existing integer partition scheme. Review storage and compression first, then explicitly allow columnstore creation. **Partition split** stays manual.
- **Rename column** uses the mapping `dbo.Customer.Name -> dbo.Customer.FullName`. Check external consumers before enabling both confirmations under High-risk permissions. Editing the mapping clears these confirmations.

For backfill, use an otherwise unchanged heap and add a single column such as `Flag int NOT NULL CONSTRAINT DF_Flag DEFAULT (7)` to the target definition. Only enable the integer backfill control when 7 is appropriate for all existing rows and future inserts. A successful rerun preserves later edits.

### Local API

Run `npm ci` and `npm run build` first. JavaScript and TypeScript consumers use the same built ES module. TypeScript resolves `dist/index.d.ts` alongside it. The entry point exports `Options`, `Result`, `Difference`, `Step` and `Diagnostic` as types.

```js
import { compare } from './dist/index.js'
const current = 'CREATE TABLE dbo.Customer (Name varchar(100) NULL)'
const target = 'CREATE TABLE dbo.Customer (Name varchar(200) NULL)'
const result = compare(current, target, { collation: 'Latin1_General_100_BIN2' })
console.log(result.steps.map(({feature, risk, blockers}) => ({feature, risk, blockers})))
```

The example intentionally lacks deployment confirmations. An empty migration means nothing can be exported or nothing needs changing. Check blocked, incomplete, steps and diagnostics before interpreting the result.

## Safety and privacy

Review [the deployment checklist](docs/safety.md). Back up and test restoration, validate in representative staging and coordinate exclusive access. Never deploy solely on a green comparison. Use a new SSMS session, connected directly to the intended database. Server metadata and data checks can be expensive. Failures must be investigated before retrying.

All DDL processing happens in a local module worker. No database connection, uploads, analytics or runtime dependencies. The app stores only the Doc Weave Kit language and theme preferences. Files, clipboard, downloads, browser session restore and JSON reports can contain sensitive definitions. Clear the editors when finished. For sensitive use, review the source and serve it locally.

## Development and deployment

Use Node 22+ (tested with 24.24.0). TypeScript 5.9.3 is the only development dependency.

```sh
npm ci
npm run check
npm test
python -m http.server 8123 --bind 127.0.0.1 --directory dist
```

Open http://127.0.0.1:8123/ locally. After building, the app works offline over HTTP. `npm test` builds first, checks the generated declarations and runs the Node suites on the compiled modules. Use `npm run build` to refresh `dist/` after edits. The source entry point is `src/index.ts`. Keep relative import specifiers ending in `.js` for browsers and Node.

Run `bash scripts/integration.sh 2019` or `bash scripts/integration.sh 2022` only on a disposable Docker test host after accepting the SQL Server Developer license. Each command creates its own isolated synthetic instance without publishing a port. CI also runs strict type checks across all application sources and a separate Web Worker check and Playwright in Chrome. See [verification](docs/verification.md) and [progress](PROGRESS.md).

Publish the tested HTML, CSS, SVG and JavaScript files from `dist/` at the root of `gh-pages` with `.nojekyll`. Keep the directory structure. The browser does not need declaration files. Run the published browser smoke workflow after deployment. The project page is a preview. The organization card links to the preview and coverage. Keep the preview label until the V1 gates pass. For future adapters see [ADR 001](docs/architecture.md). Apache-2.0.
