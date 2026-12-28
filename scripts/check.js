import { readdirSync, readFileSync } from 'node:fs'
for (const path of readdirSync('src', { recursive: true })) {
  if (/\.[cm]?js$/.test(path)) throw Error('Unexpected untyped source: '+path)
  if (!path.endsWith('.ts')) continue
  const file = 'src/' + path
  const text = readFileSync(file, 'utf8')
  if (/\b(eval|fetch|XMLHttpRequest|innerHTML|Function|sendBeacon)\b/.test(text)
    || (/^(ui|core)\//.test(path) && /dialects\/sqlserver/.test(text))) throw Error(file)
}
