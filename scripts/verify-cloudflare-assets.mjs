import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'

const dist = resolve('dist')
const indexPath = join(dist, 'index.html')

function fail(message) {
  console.error(`[cloudflare-assets] ${message}`)
  process.exitCode = 1
}

if (!existsSync(indexPath)) {
  fail('dist/index.html is missing; refusing to publish an incomplete SPA bundle.')
  process.exit()
}

const html = readFileSync(indexPath, 'utf8')
const references = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
  .map((match) => match[1])
  .filter((value) => value.startsWith('/assets/') || value.startsWith('assets/'))

const jsReferences = references.filter((value) => /\\.m?js(?:$|[?#])/.test(value))
if (jsReferences.length === 0) {
  fail('index.html does not reference any built JavaScript entry point.')
}

for (const reference of references) {
  const relative = decodeURIComponent(reference.split(/[?#]/, 1)[0]).replace(/^\\//, '')
  const target = resolve(dist, relative)
  if (!target.startsWith(dist + sep) || !existsSync(target)) {
    fail(`referenced asset is missing: ${reference}`)
  }
}

const assetsDir = join(dist, 'assets')
const jsFiles = existsSync(assetsDir)
  ? readdirSync(assetsDir).filter((name) => /\\.m?js$/.test(name))
  : []
if (jsFiles.length === 0) fail('dist/assets contains no JavaScript bundles.')

if (process.exitCode) process.exit(1)
console.log(`[cloudflare-assets] OK: ${jsReferences.length} JS entry reference(s), ${references.length} asset reference(s), ${jsFiles.length} JS bundle(s).`)
