$ErrorActionPreference = 'Continue'

# Invoked by Windows through the dsh-turn-notifier: protocol when a toast is
# clicked. Arguments: the launched URI and the shared pending-request path.
$uri = [string]$args[0]
$pendingPath = [string]$args[1]

if ($uri -notmatch 'session=([0-9A-Za-z_-]+)') { exit 0 }
$sessionId = $matches[1]

# The page cannot be pushed to from outside the browser, so the click leaves a
# small request on disk; the plugin's Client half picks it up and navigates.
if ($pendingPath) {
  try {
    $directory = Split-Path -Parent $pendingPath
    if (-not (Test-Path -LiteralPath $directory)) {
      [void](New-Item -ItemType Directory -Path $directory -Force)
    }
    $payload = @{
      sessionId = $sessionId
      at = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
      nonce = [guid]::NewGuid().ToString('n')
    } | ConvertTo-Json -Compress
    [System.IO.File]::WriteAllText($pendingPath, $payload, [System.Text.UTF8Encoding]::new($false))
  } catch {
    # Keep going: bringing the window forward is still useful.
  }
}

# Resolve the app's own protocol, which restores and focuses the main window.
try { Start-Process -FilePath 'dsh://open' } catch { }
