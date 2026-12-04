/**
 * Revert the rail patch set: write the untouched bundles back to the
 * app.asar.unpacked copies the archive header already points at.
 *
 * The archive header itself is left as is (the two entries stay `unpacked`);
 * with the original text in place that is behaviourally identical to stock DSH.
 *
 *   node tools/rail-switch/restore.mjs
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const UNPACKED = 'D:\\DeepseekHarness\\resources\\app.asar.unpacked'
const TARGETS = [
  ['original-client.js', join(UNPACKED, 'dsh', 'node_modules', '@deepseek-ai', 'dsh-client-ui-chat', 'lib', 'client.js')],
  ['original-host-outline.js', join(UNPACKED, 'dsh', 'node_modules', '@deepseek-ai', 'dsh-session-turn-outline', 'lib', 'index.js')],
]

for (const [backup, target] of TARGETS) {
  const source = join(HERE, backup)
  if (!existsSync(source)) throw new Error(`missing original: ${source}`)
  writeFileSync(target, readFileSync(source, 'utf8'), 'utf8')
  console.log(`restored ${target}`)
}
console.log('restart DSH to serve the original bundles again')
