// Compile against emitted declarations to catch broken consumer imports and widening.
import {compare, dialect, type Options, type Result, type Status} from '../../dist/index.js'

const options:Options = {version:2019, names:'exact', completeColumns:true}
const report:Result = compare('', '', options, new AbortController().signal)
const statuses:Status[] = report.diff.map(d=>d.status)
const sql:string = report.migration
dialect.parse('', 'current', {...dialect.defaults,...options})

type Reject<T extends false> = T
type Input = NonNullable<Parameters<typeof compare>[2]>
export type InvalidApprovals = Reject<{maintenance:string} extends Input ? true : false>
export type InvalidVersions = Reject<{version:2025} extends Input ? true : false>
export type InvalidPolicy = Reject<{names:'case-insensitive'} extends Input ? true : false>
export type InvalidResult = Reject<number extends ReturnType<typeof compare>['migration'] ? true : false>
void statuses
void sql
