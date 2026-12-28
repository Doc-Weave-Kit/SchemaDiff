import { readdirSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
for (const path of readdirSync('src', { recursive: true }).filter(p => p.endsWith('.js'))) {
  const file = 'src/' + path
  execFileSync(process.execPath, ['--check', file])
  const text = readFileSync(file, 'utf8')
  if (/\b(eval|fetch|XMLHttpRequest|innerHTML|Function|sendBeacon)\b/.test(text)
    || (/^(ui|core)\//.test(path) && /dialects\/sqlserver/.test(text))) throw Error(file)
}
