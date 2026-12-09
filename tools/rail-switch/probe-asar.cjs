const fs = require('node:fs')
const root = 'D:/DeepseekHarness/resources/app.asar'
const client = root + '/dsh/node_modules/@deepseek-ai/dsh-client-ui-chat/lib/client.js'
const host = root + '/dsh/node_modules/@deepseek-ai/dsh-session-turn-outline/lib/index.js'
const bundle = fs.readFileSync(client, 'utf8')
const outline = fs.readFileSync(host, 'utf8')
const bridge = fs.readFileSync('F:/Downloads/dsh-work/turn-visibility/client.js', 'utf8')
console.log(JSON.stringify({
  electron: process.versions.electron,
  clientChars: bundle.length,
  hasHumanOnlyFilter: bundle.includes('railHumanOnlyOn'),
  hasSettingsRow: bundle.includes('rail-human-only'),
  hasPositionMarker: bundle.includes('rail-position'),
  hasMiniScrollbar: bundle.includes('RailMiniScrollbar'),
  hasHiddenFilter: bundle.includes('function railHiddenSet('),
  hasHiddenSubscription: bundle.includes('dsh-turn-visibility'),
  hasJumpFallback: bundle.includes('scrollToTurnAtOrAfter(item.turn)'),
  hostChars: outline.length,
  hostHasCommandPrompt: outline.includes('case "command/run"'),
  hostStateVersion3: outline.includes('stateVersion: 3,'),
  pluginPublishesBridge: bridge.includes('__dshTurnVisibility') && bridge.includes('dsh-turn-visibility'),
}, null, 2))
