import { cpSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'

rmSync('dist', {recursive:true, force:true})
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc')
execFileSync(process.execPath, [tsc, '-p', 'tsconfig.json'], {stdio:'inherit'})
cpSync('src', 'dist', {recursive:true, filter:path=>!path.endsWith('.ts')})
