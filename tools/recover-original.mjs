/**
 * Recover the ORIGINAL (pre-patch) payload of archive entries that are marked
 * `unpacked` in the current header. The patch only rewrote the header JSON; the
 * packed payloads inside the data region are untouched and still contiguous, so
 * an unpacked entry's original bytes are the gap between its packed neighbours.
 *
 *   node tools/recover-original.mjs <archive> <entryPath> <outFile>
 */
import { readFileSync, writeFileSync } from 'node:fs'

const [, , archivePath, entryPath, outFile] = process.argv
if (archivePath === undefined || entryPath === undefined || outFile === undefined) {
  console.error('usage: node tools/recover-original.mjs <archive> <entryPath> <outFile>')
  process.exit(2)
}

const buf = readFileSync(archivePath)
const headerSize = buf.readUInt32LE(4)
const jsonLen = buf.readUInt32LE(12)
const header = JSON.parse(buf.subarray(16, 16 + jsonLen).toString('utf8'))
const dataStart = 8 + headerSize

function walk(node, prefix, out) {
  for (const [name, entry] of Object.entries(node.files ?? {})) {
    const path = prefix === '' ? name : `${prefix}/${name}`
    if (entry.files !== undefined) walk(entry, path, out)
    else out.push({ path, entry })
  }
  return out
}

const files = walk(header, '', [])
let cursor = 0
let found
for (let index = 0; index < files.length; index++) {
  const { path, entry } = files[index]
  const size = Number(entry.size)
  if (entry.offset === undefined) {
    if (path !== entryPath) {
      // An unpacked entry we were not asked about: advance by its original size,
      // which is the next packed entry's offset when there is exactly one gap.
      let next = index + 1
      while (next < files.length && files[next].entry.offset === undefined) next++
      const nextOffset = next < files.length ? Number(files[next].entry.offset) : undefined
      if (nextOffset !== undefined && next === index + 1) cursor = nextOffset
      else throw new Error(`cannot size unpacked entry ${path} (neighbours ambiguous)`)
      continue
    }
    // The entry we want: it must be followed by a packed entry, so its original
    // payload runs from the current cursor to that neighbour's offset.
    let next = index + 1
    while (next < files.length && files[next].entry.offset === undefined) next++
    if (next >= files.length) throw new Error('target unpacked entry has no packed successor')
    const start = cursor
    const end = Number(files[next].entry.offset)
    found = { start, end, size: end - start }
    break
  }
  const offset = Number(entry.offset)
  if (offset !== cursor) throw new Error(`packed entry ${path} at ${offset} but cursor is ${cursor}`)
  cursor = offset + size
}

if (found === undefined) throw new Error(`entry not found or not unpacked: ${entryPath}`)
const bytes = buf.subarray(dataStart + found.start, dataStart + found.end)
writeFileSync(outFile, bytes)
console.log(JSON.stringify({
  entryPath,
  originalSize: found.size,
  wrote: outFile,
  head: bytes.subarray(0, 48).toString('utf8').replaceAll('\n', '\\n'),
}, null, 2))
