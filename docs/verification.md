# Preview verification

## Current TypeScript build

Run `npm ci`, `npm run check` and `npm test` on Node 22+ before the resource and browser checks below. The test command builds `dist/` and validates the public declarations. Run `python scripts/verify-assets.py` after publishing the compiled assets. See [progress](../PROGRESS.md) for migration evidence.

## Historical JavaScript preview evidence

Use the source tree at [5c6aeb9](https://github.com/Doc-Weave-Kit/SchemaDiff/tree/5c6aeb901f25f3ea38f2964a3697ef81413c9fe6/src). The same browser files were introduced by [6eeab67](https://github.com/Doc-Weave-Kit/SchemaDiff/commit/6eeab676e2fa679eb7c0b3b7a73aa86477ff5238). Documentation and black-box regression tests can advance independently of this build.

| Check | Command or setup | Evidence |
| --- | --- | --- |
| Source and build | Node 24.24.0 locally, Node 24 on CI. Run `npm run check`, `npm test`, `npm run build`, then `diff -qr src dist`. CI checks the generic core with TypeScript 5.9.3. | [Build job](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/runs/52284025274/job/161690957544) |
| Resource bound | `node --max-old-space-size=256 scripts/benchmark.js` compares 2,500 tables in reverse order on each side including native types and indexes. The test materializes JSON and fails over 20 seconds. | [Runner](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/runs/52284025274/job/161690957544) recorded 1,011 ms and process peak RSS of 308,488 KiB. V8 old space is only part of process memory. |
| Browser | Serve dist on 127.0.0.1 port 8123. Install Playwright 1.51.0 and WebKit. Run `CHROME="$(which google-chrome)" EXPECT_SQL=1 python scripts/browser.py` and `python scripts/webkit.py`. | [Chromium](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/runs/52284025274/job/161690958059) and [WebKit](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/runs/52284025255). Mobile coverage uses the Playwright iPhone 13 profile, not physical hardware. |
| Independent grammar | `bash scripts/reference.sh` uses .NET 8 and Microsoft.SqlServer.TransactSql.ScriptDom 161.8901.0 with the 150 and 160 parsers. | [262 cases](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/runs/52283812919/job/161690248391) including export syntax, invalid inputs, emitted SQL and inner dynamic batches. Parser acceptance alone cannot verify data behavior. |
| Database | Run `bash scripts/integration.sh 2019` and `bash scripts/integration.sh 2022` in sequence on a disposable Docker host. Review the Developer license first. | [Public comparison API](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/runs/52283148482) and [isolated suites](https://github.com/Doc-Weave-Kit/SchemaDiff/actions/runs/52285202958). |

The two official Linux images are SQL Server Developer 2019 CU28 (15.0.4385.2, 2019-CU28-ubuntu-20.04) and 2022 CU16 (16.0.4165.4, 2022-CU16-ubuntu-22.04). Each job creates only synthetic Trial and Reference databases. No server port is published. SQLCMD returns a nonzero exit on failures. Negative tests assert both the exit status and the expected error. A readiness timeout, skipped engine or unexpected error cannot count as evidence.

## Audit boundaries

- **Parser and input.** Unsupported structural statements produce diagnostics. The release suite supplies unsafe identifiers, hidden DDL, conditional changes, SQLCMD, mismatched database settings and incomplete confirmations. The compiler uses typed fields and quotes generated names and literals. Dynamic batches are also tested through ScriptDom. The browser uses text nodes and a local module worker. Session preferences are limited to language and theme.
- **Scope and graph.** An independent transitive-closure check covers all 512 directed three-vertex graphs. A separate expected edge list covers composite FK owners and ordered matching keys. Live checks use cyclic references between existing keys. Only explicitly included and verified tables can change. No dynamic consumers or application SQL can be proven absent from catalog state.
- **Transaction and drift.** The public-output suite checks 20 operation families on both engine targets. It checks transaction and guard order, read-only verification and negative gates without calling internal generation functions. The real engines exercise independent catalog reads, invalid data, schema drift, authorization, rollback, strict mode, reruns and a second session competing for the deployment lock. A successful PRINT before commit has no evidentiary value.
- **Release scope.** These are automated checks and a maintainer-side audit. No independent human security sign-off, physical iPhone measurement or production workload certification is implied. Keep the preview designation while the outstanding release checks in [TODO](../TODO.md) remain open.
