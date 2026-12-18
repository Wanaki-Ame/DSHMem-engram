/**
 * Manifest and shipped-entrypoint guards. These run without a DSH runtime so
 * a version bump, a renamed package, or a missing export fails in `npm test`
 * before a user-facing package is published.
 */

import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const root = new URL('../', import.meta.url)
const read = path => readFileSync(new URL(path, root), 'utf8')
const pkg = JSON.parse(read('package.json'))

test('the package manifest exposes the bundle, client, locale, and icon exports', () => {
  assert.equal(pkg.name, 'dsh-engram')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.deepEqual(pkg.dsh.client.inject, ['@deepseek-ai/dsh-client-connection'])
  assert.equal(pkg.exports['.'], './dist/index.js')
  assert.equal(pkg.exports['./client'], './client/client.js')
  assert.equal(pkg.exports['./package.json'], './package.json')
  assert.equal(pkg.exports['./locale/*.json'], './locale/*.json')
  assert.equal(pkg.exports['./icon'], './icon.svg')
})

test('the manifest declares the DSH 0.2.2-rc.2 through 0.3.x compatibility range', () => {
  // DSH evaluates engines.dsh alone when present (`includePrerelease: true`),
  // so 0.3.0-rc.2 and later 0.3.x releases must fall inside the range.
  assert.equal(pkg.engines.dsh, '>=0.2.2-rc.2 <0.4.0-0')
  assert.match(pkg.engines.node, />=22\.19\.0/u)
  for (const peer of ['@deepseek-ai/dsh-llm', '@deepseek-ai/dsh-storage-domain', '@deepseek-ai/dsh-tools']) {
    assert.equal(pkg.peerDependencies[peer], '>=0.2.2-rc.2 <0.4.0-0')
    assert.equal(pkg.peerDependenciesMeta[peer].optional, true)
  }
})

test('the bundle patch inserts the Engram row under the package name', () => {
  const patch = read('cordis.patch.yml')
  assert.match(patch, /id:\s*dshmem\b/u)
  assert.match(patch, /name:\s*dsh-engram\b/u)
})

test('the published file list carries every runtime entrypoint', () => {
  for (const entry of ['dist', 'client', 'cordis.patch.yml', 'locale/*.json', 'icon.svg', 'README.md', 'README.en.md', 'CHANGELOG.md', 'LICENSE']) {
    assert.ok(pkg.files.includes(entry), `files includes ${entry}`)
  }
  for (const file of ['dist/index.js', 'dist/mcp/cli.js', 'client/client.js', 'cordis.patch.yml', 'locale/en.json', 'locale/zh.json', 'icon.svg', 'README.md', 'README.en.md', 'CHANGELOG.md', 'LICENSE']) {
    assert.ok(existsSync(new URL(file, root)), `${file} exists`)
  }
  assert.equal(pkg.bin?.['engram-mcp'], './dist/mcp/cli.js')
})

test('both locale files describe Engram', () => {
  const en = JSON.parse(read('locale/en.json'))
  const zh = JSON.parse(read('locale/zh.json'))
  assert.equal(en.meta.title, 'Engram')
  assert.equal(zh.meta.title, 'Engram 记忆')
  assert.match(en.meta.description, /auditable context view/u)
  assert.match(zh.meta.description, /可审计的上下文视图/u)
})
