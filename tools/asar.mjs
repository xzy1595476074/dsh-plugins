// Minimal Electron ASAR reader (no external deps).
// Layout: u32(4) | u32(headerSize) | u32(payload=4+padded) | u32(jsonLen) | json | pad
//         then file payloads at 8 + headerSize + offset.
import { readFileSync, writeFileSync } from 'node:fs'

export function readArchive(file) {
  const buf = readFileSync(file)
  const first = buf.readUInt32LE(0)
  const headerSize = buf.readUInt32LE(4)
  if (first !== 4) throw new Error(`unexpected asar magic ${first}`)
  const payloadSize = buf.readUInt32LE(8)
  if (payloadSize !== headerSize - 4) throw new Error(`unexpected pickle size ${payloadSize} / ${headerSize}`)
  const jsonLen = buf.readUInt32LE(12)
  const header = JSON.parse(buf.subarray(16, 16 + jsonLen).toString('utf8'))
  return { buf, header, jsonLen, dataStart: 8 + headerSize }
}

export function findEntry(header, path) {
  let node = header
  for (const part of path.split('/')) {
    node = node.files?.[part]
    if (node === undefined) throw new Error(`no archive entry ${path}`)
  }
  return node
}

/** Read one file's bytes; works even when the entry is marked unpacked (payload stays in the archive). */
export function readEntry(archive, path) {
  const entry = findEntry(archive.header, path)
  if (entry.offset === undefined) throw new Error(`archive entry has no payload offset: ${path}`)
  const start = archive.dataStart + Number(entry.offset)
  return archive.buf.subarray(start, start + Number(entry.size))
}

const [, , command, ...args] = process.argv
if (command === 'info') {
  const archive = readArchive(args[0])
  console.log(JSON.stringify({
    bytes: archive.buf.length,
    dataStart: archive.dataStart,
    headerSize: archive.dataStart - 8,
    jsonLen: archive.jsonLen,
  }, null, 2))
} else if (command === 'cat') {
  process.stdout.write(readEntry(readArchive(args[0]), args[1]))
} else if (command === 'header') {
  const archive = readArchive(args[0])
  console.log(JSON.stringify(findEntry(archive.header, args[1]), null, 2))
} else if (command === 'dump') {
  const archive = readArchive(args[0])
  writeFileSync(args[2], readEntry(archive, args[1]))
  console.log(`wrote ${args[2]}`)
}
