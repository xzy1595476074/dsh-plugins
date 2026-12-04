const fs = require('node:fs')
const UNPACKED = 'D:/DeepseekHarness/resources/app.asar.unpacked'
const client = UNPACKED + '/dsh/node_modules/@deepseek-ai/dsh-client-ui-chat/lib/client.js'
const host = UNPACKED + '/dsh/node_modules/@deepseek-ai/dsh-session-turn-outline/lib/index.js'
const bundle = fs.readFileSync(client, 'utf8')
const outline = fs.readFileSync(host, 'utf8')

// The archive header must still point these two entries at the unpacked copies.
// Read the archive itself with the asar wrapper disabled, or Electron would try
// to open `app.asar` as a directory inside itself.
const archive = 'D:/DeepseekHarness/resources/app.asar'
process.noAsar = true
const raw = fs.readFileSync(archive)
process.noAsar = false
const jsonLen = raw.readUInt32LE(12)
const header = JSON.parse(raw.subarray(16, 16 + jsonLen).toString('utf8'))
function entry(path) {
  let node = header
  for (const part of path.split('/')) node = node.files[part]
  return node
}
const clientEntry = entry('dsh/node_modules/@deepseek-ai/dsh-client-ui-chat/lib/client.js')
const hostEntry = entry('dsh/node_modules/@deepseek-ai/dsh-session-turn-outline/lib/index.js')

const checks = {
  electron: process.versions.electron,
  headerMarksClientUnpacked: clientEntry.unpacked === true,
  headerMarksHostUnpacked: hostEntry.unpacked === true,
  clientChars: bundle.length,
  hasFilter: bundle.includes('railHumanOnlyOn'),
  hasSettingsRow: bundle.includes('rail-human-only'),
  hasPositionMarker: bundle.includes('rail-position'),
  hasMiniScrollbar: bundle.includes('RailMiniScrollbar'),
  hasGeometryHelper: bundle.includes('function railTrackGeometry('),
  hostChars: outline.length,
  hostHasCommandPrompt: outline.includes('case "command/run"'),
  hostStateVersion3: outline.includes('stateVersion: 3,'),
}
console.log(JSON.stringify(checks, null, 2))
