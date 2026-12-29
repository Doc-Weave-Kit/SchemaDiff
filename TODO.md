# SchemaDiff — open work

## Status · 2026-12-29

[0.1.0-preview.4](https://doc-weave-kit.github.io/SchemaDiff/) is published. **82 of 84 items closed** across the original roadmap (74 of 76) and the migration SQL P0 (8 of 8). See [verification history](PROGRESS.md) and the [archived roadmap and safety requirements](https://github.com/Doc-Weave-Kit/SchemaDiff/blob/113a386b9edb78fd00840850bc3f015fc30cf017/TODO.md). Completed tasks are omitted here.

## Release gates

- [ ] **Independent review.** Review parser ambiguity, SQL generation and security, dependency ordering, transaction ownership, rollback and drift guards. Record findings against the reviewed commit and resolve any release blockers.

- [ ] **V1 release.** After independent review and all mandatory checks pass on the release candidate, publish the version, commit and known limitations. Keep unsupported syntax diagnostics accurate and update the project page and organization card together.

## Product and safety contract

Maintain the independent Apache-2.0 project, SQL Server only for V1, with a local bilingual browser UI and extensible dialect adapter. Keep the project Pages link under the organization's core Projects. Never upload, persist or execute user DDL automatically. Use synthetic tests only.

CURRENT is the existing schema and TARGET is the intended schema. Compare semantic definitions. Preserve scope and completeness protections, explicit rename mappings, risk permissions and dependency ordering. Block unsupported or ambiguous structure. Do not silently export partial plans or replay input batches.

**Basic SQL** is the default review-only export. **Guarded SQL** requires database and maintenance confirmation, complete metadata, data checks, transaction ownership, exact OLD/TARGET drift guards, rerun handling and final verification. Never silently change mode or infer deployment confirmations. Follow [ADR 003](docs/architecture.md), [coverage](docs/coverage.md) and the [safety checklist](docs/safety.md). Verify the full guarded matrix on real disposable SQL Server instances before release.

## Workflow for Work / coding agents

1. Read TODO.md, PROGRESS.md, repository state and previous commits before changing code. Start with the highest-priority open task. Do not implement all phases in a single unreviewable commit.
2. Work in coherent small steps; write tests alongside each feature. For a completed item record exact test evidence and commit in PROGRESS.md; remove/check off only genuinely completed TODO items. If blocked, keep task pending and record reason. Update coverage and docs as implementation evolves. Preserve a runnable branch where possible.
3. Prefer safe narrow verified scope over a broad unsafe generator. Parser breadth is not permission to generate migrations. Do not claim integration tests ran when only mocked/JS tests ran.
4. Update PROGRESS.md before interruption with current phase, files/commits, completed tests, failures, pending actions and next concrete step. Re-read it on resume. Use English as primary documentation; provide Chinese user docs.
5. Scope change in this plan requires explicit justification and documented approval/ADR when it weakens safety or expands database support. SQL Server only in V1; future-dialect extensibility is mandatory now, implementation of additional dialects is deferred.
