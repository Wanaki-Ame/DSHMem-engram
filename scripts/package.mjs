/**
 * Build the user-facing Engram release assets from a built checkout:
 *
 *   release/dsh-engram-<version>.tgz   npm-pack tarball for a direct plugin spec
 *   release/dsh-engram-<version>.zip   same tree under dsh-engram-<version>/ for
 *                                      extraction + "add plugin → local folder"
 *   release/SHA256SUMS.txt             checksums for both archives
 *   release/RELEASE_NOTES.md           this version's CHANGELOG section + install notes
 *
 * Run through `npm run package` (which builds first) or `node scripts/package.mjs`.
 * The script verifies the packed file list against the runtime entrypoints and
 * re-reads the generated ZIP records before reporting success.
 */

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateRawSync, inflateRawSync } from 'node:zlib'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packagePath = join(root, 'package.json')
const pkg = JSON.parse(readFileSync(packagePath, 'utf8'))
const tag = `${pkg.name}-${pkg.version}`

function fail(message) {
  console.error(`package: ${message}`)
  process.exit(1)
}

function parseOut() {
  const index = process.argv.indexOf('--out')
  if (index === -1) return join(root, 'release')
  const value = process.argv[index + 1]
  if (value === undefined || value === '' || value.startsWith('--')) fail('--out needs a directory')
  return resolve(value)
}

const outDir = parseOut()
const tempDir = join(outDir, `.unpacked-${tag}`)

const requiredRuntime = [
  'dist/index.js',
  'dist/mcp/cli.js',
  'client/client.js',
  'cordis.patch.yml',
  'locale/en.json',
  'locale/zh.json',
  'icon.svg',
]
for (const file of requiredRuntime) {
  if (!existsSync(join(root, file))) fail(`${file} is missing; run \`npm run build\` first`)
}
if (pkg.files === undefined || !pkg.files.includes('CHANGELOG.md')) {
  fail('package.json files must include CHANGELOG.md')
}

mkdirSync(outDir, { recursive: true })
rmSync(tempDir, { recursive: true, force: true })
rmSync(join(outDir, `${tag}.tgz`), { force: true })
rmSync(join(outDir, `${tag}.zip`), { force: true })

// ---- 1. npm pack: the canonical installable tarball -------------------------
const npmCli = process.env.npm_execpath
const packArgs = ['pack', '--json', '--pack-destination', outDir]
let packCommand = process.execPath
let packCommandArgs = [npmCli, ...packArgs]
let packOptions = {}
if (npmCli === undefined || npmCli === '' || !existsSync(npmCli)) {
  // Direct `node scripts/package.mjs` invocation: use npm from PATH. Windows
  // ships npm as npm.cmd, which needs a shell; quote paths that may have spaces.
  if (process.platform === 'win32') {
    const quoted = packArgs.map(arg => (/[\s"]/u.test(arg) ? `"${arg.replaceAll('"', '\\"')}"` : arg)).join(' ')
    packCommand = `npm ${quoted}`
    packCommandArgs = []
    packOptions = { shell: true }
  } else {
    packCommand = 'npm'
    packCommandArgs = packArgs
  }
}
const packed = spawnSync(
  packCommand,
  packCommandArgs,
  { cwd: root, encoding: 'utf8', ...packOptions },
)
if (packed.status !== 0) fail(`npm pack failed:\n${packed.stdout}\n${packed.stderr}`)
let report
try {
  report = JSON.parse(packed.stdout)
} catch (error) {
  fail(`npm pack did not return JSON: ${String(error)}\n${packed.stdout}`)
}
const packInfo = report[0]
if (packInfo === undefined || packInfo.filename !== `${tag}.tgz`) {
  fail(`npm pack returned unexpected filename ${String(packInfo?.filename)}`)
}
const packedPaths = new Set(packInfo.files.map(file => file.path.split(sep).join('/')))
for (const file of [...requiredRuntime, 'README.md', 'README.en.md', 'CHANGELOG.md', 'LICENSE', 'package.json']) {
  if (!packedPaths.has(file)) fail(`the tarball is missing ${file}`)
}
if ([...packedPaths].some(path => path.startsWith('src/') || path.startsWith('test/'))) {
  fail('the tarball must not ship source or test directories')
}
const tgzPath = join(outDir, `${tag}.tgz`)

// ---- 2. Unpack and re-zip the same tree under one versioned folder -----------
mkdirSync(tempDir, { recursive: true })
const extract = spawnSync('tar', ['-xzf', tgzPath, '-C', tempDir], { encoding: 'utf8' })
if (extract.error !== undefined || extract.status !== 0) {
  fail(`tar could not extract the tarball: ${extract.error?.message ?? extract.stderr}`)
}
const unpackedRoot = join(tempDir, 'package')
if (!existsSync(join(unpackedRoot, 'package.json'))) fail('the tarball did not contain package/')

/** Walk files in a stable order, relative to `dir`, with `/` separators. */
function walkFiles(dir, prefix = '') {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = join(dir, entry.name)
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    if (entry.isDirectory()) out.push(...walkFiles(full, rel))
    else if (entry.isFile()) out.push({ full, rel })
  }
  return out
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let value = n
    for (let k = 0; k < 8; k += 1) value = (value & 1) !== 0 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    table[n] = value >>> 0
  }
  return table
})()

function crc32(buffer) {
  let value = 0xffffffff
  for (const byte of buffer) value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8)
  return (value ^ 0xffffffff) >>> 0
}

/** Build a deterministic ZIP (fixed 1980-01-01 timestamp, UTF-8 names). */
function writeZip(target, prefix, files) {
  const records = []
  const chunks = []
  let offset = 0
  for (const { full, rel } of files) {
    const data = readFileSync(full)
    const deflated = deflateRawSync(data, { level: 9 })
    const useDeflate = deflated.length < data.length
    const body = useDeflate ? deflated : data
    const method = useDeflate ? 8 : 0
    const name = Buffer.from(`${prefix}/${rel}`, 'utf8')
    const crc = crc32(data)

    const local = Buffer.alloc(30 + name.length)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6) // UTF-8 names
    local.writeUInt16LE(method, 8)
    local.writeUInt16LE(0, 10) // time 00:00:00
    local.writeUInt16LE(0x21, 12) // date 1980-01-01
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26)
    local.writeUInt16LE(0, 28)
    name.copy(local, 30)

    records.push({ name, method, crc, compressed: body.length, uncompressed: data.length, offset })
    chunks.push(local, body)
    offset += local.length + body.length
  }

  const centralParts = []
  let centralSize = 0
  for (const record of records) {
    const central = Buffer.alloc(46 + record.name.length)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4) // made by: 2.0
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(record.method, 10)
    central.writeUInt16LE(0, 12)
    central.writeUInt16LE(0x21, 14)
    central.writeUInt32LE(record.crc, 16)
    central.writeUInt32LE(record.compressed, 20)
    central.writeUInt32LE(record.uncompressed, 24)
    central.writeUInt16LE(record.name.length, 28)
    central.writeUInt16LE(0, 30) // extra
    central.writeUInt16LE(0, 32) // comment
    central.writeUInt16LE(0, 34) // disk
    central.writeUInt16LE(0, 36) // internal attrs
    central.writeUInt32LE(0, 38) // external attrs
    central.writeUInt32LE(record.offset, 42)
    record.name.copy(central, 46)
    centralParts.push(central)
    centralSize += central.length
  }

  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(0, 4)
  end.writeUInt16LE(0, 6)
  end.writeUInt16LE(records.length, 8)
  end.writeUInt16LE(records.length, 10)
  end.writeUInt32LE(centralSize, 12)
  end.writeUInt32LE(offset, 16)
  end.writeUInt16LE(0, 20)

  writeFileSync(target, Buffer.concat([...chunks, ...centralParts, end]))
}

/** Re-read a generated ZIP through its central directory and verify every body. */
function verifyZip(zipPath, expectedPrefix, expectedFiles) {
  const zip = readFileSync(zipPath)
  let endOffset = -1
  for (let i = zip.length - 22; i >= 0; i -= 1) {
    if (zip.readUInt32LE(i) === 0x06054b50) { endOffset = i; break }
  }
  if (endOffset < 0) fail('zip end-of-central-directory record is missing')
  const total = zip.readUInt16LE(endOffset + 10)
  const centralOffset = zip.readUInt32LE(endOffset + 16)
  let cursor = centralOffset
  let count = 0
  const seen = new Set()
  while (cursor < endOffset) {
    if (zip.readUInt32LE(cursor) !== 0x02014b50) fail('zip central directory entry is corrupt')
    const method = zip.readUInt16LE(cursor + 10)
    const crc = zip.readUInt32LE(cursor + 16)
    const compressed = zip.readUInt32LE(cursor + 20)
    const uncompressed = zip.readUInt32LE(cursor + 24)
    const nameLength = zip.readUInt16LE(cursor + 28)
    const extraLength = zip.readUInt16LE(cursor + 30)
    const commentLength = zip.readUInt16LE(cursor + 32)
    const localOffset = zip.readUInt32LE(cursor + 42)
    const name = zip.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8')
    const localNameLength = zip.readUInt16LE(localOffset + 26)
    const localExtraLength = zip.readUInt16LE(localOffset + 28)
    const dataStart = localOffset + 30 + localNameLength + localExtraLength
    const body = zip.subarray(dataStart, dataStart + compressed)
    const data = method === 8 ? inflateRawSync(body) : body
    if (data.length !== uncompressed || crc32(data) !== crc) fail(`zip entry corrupted: ${name}`)
    if (!name.startsWith(`${expectedPrefix}/`)) fail(`zip entry escaped prefix: ${name}`)
    seen.add(name.slice(expectedPrefix.length + 1))
    count += 1
    cursor += 46 + nameLength + extraLength + commentLength
  }
  if (count !== total) fail(`zip entry count mismatch: ${count} vs ${total}`)
  for (const file of expectedFiles) {
    if (!seen.has(file)) fail(`zip is missing ${file}`)
  }
}

const files = walkFiles(unpackedRoot)
const zipPath = join(outDir, `${tag}.zip`)
writeZip(zipPath, tag, files)
verifyZip(zipPath, tag, files.map(file => file.rel))

// ---- 3. Release notes and checksums -----------------------------------------
function changelogSection(version) {
  const lines = readFileSync(join(root, 'CHANGELOG.md'), 'utf8').split(/\r?\n/)
  const start = lines.findIndex(line => line.startsWith(`## [${version}]`))
  if (start === -1) return `## ${tag}\n`
  let end = lines.findIndex((line, index) => index > start && line.startsWith('## ['))
  if (end === -1) end = lines.length
  return lines.slice(start, end).join('\n').trim() + '\n'
}

const notes = `${changelogSection(pkg.version)}
## 安装

- **GitHub 仓库**：在 DSH 的「插件 → 添加插件」中填入
  \`https://github.com/Wanaki-Ame/DSHMem-engram\`（仓库已包含构建产物 \`dist/\`）。
- **离线包（tgz）**：下载 \`${tag}.tgz\`，把它作为安装 spec 填入（或本地绝对路径）。
- **离线包（zip）**：下载 \`${tag}.zip\` 并解压，然后在「添加插件 → 本地目录」选择解压出的 \`${tag}/\` 目录。

校验下载：\`SHA256SUMS.txt\` 与两个归档放在同一目录，使用
\`sha256sum -c SHA256SUMS.txt\`（PowerShell：\`Get-FileHash\`）。

兼容：DSH 0.2.2-rc.2 及以上至 0.3.x（含 0.3.0-rc.2）。内部插件行 id 仍为 \`dshmem\`，
数据目录 \`~/.dsh/dshmem\` 与设置命名空间不变。
`
writeFileSync(join(outDir, 'RELEASE_NOTES.md'), notes)

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}
const archives = [`${tag}.tgz`, `${tag}.zip`]
const sums = archives.map(name => `${sha256(join(outDir, name))}  ${name}`).join('\n') + '\n'
writeFileSync(join(outDir, 'SHA256SUMS.txt'), sums)

rmSync(tempDir, { recursive: true, force: true })

const size = path => `${(statSync(path).size / 1024).toFixed(1)} KiB`
console.log(`package: ${tag}`)
for (const name of archives) console.log(`  ${name}  (${size(join(outDir, name))})`)
console.log(`  SHA256SUMS.txt  (${size(join(outDir, 'SHA256SUMS.txt'))})`)
console.log(`  RELEASE_NOTES.md`)
console.log(`  ${files.length} files in the archive, runtime entrypoints verified`)
console.log(`output: ${outDir}`)
