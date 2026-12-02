$ErrorActionPreference = 'Continue'

# All user-visible text arrives through environment variables so that this file
# stays pure ASCII and needs no quoting or encoding tricks at the call site.
$title = [string]$env:DSH_NOTIFY_TITLE
$body = [string]$env:DSH_NOTIFY_BODY
$appId = [string]$env:DSH_NOTIFY_APPID
$sender = [string]$env:DSH_NOTIFY_SENDER
$icon = [string]$env:DSH_NOTIFY_ICON
$procName = [string]$env:DSH_NOTIFY_PROCESS
$scheme = [string]$env:DSH_NOTIFY_SCHEME
$handler = [string]$env:DSH_NOTIFY_HANDLER
$pendingPath = [string]$env:DSH_NOTIFY_PENDING
$launch = [string]$env:DSH_NOTIFY_LAUNCH
$mode = [string]$env:DSH_NOTIFY_MODE
$scenario = [string]$env:DSH_NOTIFY_SCENARIO
$tag = [string]$env:DSH_NOTIFY_TAG
$silent = ([string]$env:DSH_NOTIFY_SILENT) -eq '1'
$wantFlash = ([string]$env:DSH_NOTIFY_FLASH) -eq '1'
$wantToast = ([string]$env:DSH_NOTIFY_TOAST) -eq '1'

$flashCount = 6
[void][int]::TryParse([string]$env:DSH_NOTIFY_FLASH_COUNT, [ref]$flashCount)
if ($flashCount -le 0) { $flashCount = 6 }

# Attention notices share one group so a later run can take the same one back.
$group = 'dsh-attention'

# Withdrawing a notice: no toast, no flash, just remove it from the center.
if ($mode -eq 'remove') {
  try {
    $null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
    if ($tag -and $appId) {
      [Windows.UI.Notifications.ToastNotificationManager]::History.Remove($tag, $group, $appId)
    }
    Write-Output 'removed'
  } catch {
    Write-Output ('remove-fail: ' + $_.Exception.Message)
  }
  Write-Output 'done'
  exit 0
}

# Windows shows the app name of a toast notification from its AppUserModelId.
# The Harness sets that id at runtime but registers no display name, so a
# desktop-app toast would appear nameless. One idempotent HKCU write fixes it.
if ($sender -and $appId) {
  try {
    $key = 'HKCU:\Software\Classes\AppUserModelId\' + $appId
    if (-not (Test-Path -LiteralPath $key)) {
      [void](New-Item -Path $key -Force)
      [void](New-ItemProperty -Path $key -Name 'DisplayName' -Value $sender -PropertyType String -Force)
      if ($icon) {
        [void](New-ItemProperty -Path $key -Name 'IconUri' -Value $icon -PropertyType String -Force)
      }
      Write-Output 'sender-registered'
    }
  } catch {
    Write-Output ('sender-fail: ' + $_.Exception.Message)
  }
}

# Clicking the toast runs a protocol handler that records the session and
# focuses the app. Registration is idempotent and re-checked on every run, so a
# moved plugin directory heals itself.
if ($scheme -and $handler -and (Test-Path -LiteralPath $handler)) {
  try {
    $shellExe = [System.Diagnostics.Process]::GetCurrentProcess().MainModule.FileName
    $commandKey = 'HKCU:\Software\Classes\' + $scheme + '\shell\open\command'
    $rootKey = 'HKCU:\Software\Classes\' + $scheme
    $expected = '"' + $shellExe + '" -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $handler + '" "%1"'
    if ($pendingPath) { $expected = $expected + ' "' + $pendingPath + '"' }

    $current = $null
    try { $current = (Get-ItemProperty -LiteralPath $commandKey -ErrorAction Stop).'(default)' } catch { }

    if ($current -ne $expected) {
      [void](New-Item -Path $rootKey -Force)
      Set-Item -LiteralPath $rootKey -Value ('URL:' + $scheme)
      [void](New-ItemProperty -LiteralPath $rootKey -Name 'URL Protocol' -Value '' -PropertyType String -Force)
      [void](New-Item -Path $commandKey -Force)
      Set-Item -LiteralPath $commandKey -Value $expected
      Write-Output 'scheme-registered'
    }
  } catch {
    Write-Output ('scheme-fail: ' + $_.Exception.Message)
  }
}

# Taskbar attention: flashing works even when notifications are muted by
# Focus Assist, so it is deliberately independent of the toast below.
if ($wantFlash -and $procName) {
  try {
    Add-Type -Language CSharp -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class DshNotifierWindowFlash
{
    [StructLayout(LayoutKind.Sequential)]
    public struct FLASHWINFO
    {
        public uint cbSize;
        public IntPtr hwnd;
        public uint dwFlags;
        public uint uCount;
        public uint dwTimeout;
    }

    [DllImport("user32.dll")]
    public static extern bool FlashWindowEx(ref FLASHWINFO pwfi);

    public static bool Flash(long handle, uint count)
    {
        FLASHWINFO info = new FLASHWINFO();
        info.cbSize = (uint)Marshal.SizeOf(typeof(FLASHWINFO));
        info.hwnd = new IntPtr(handle);
        info.dwFlags = 0x00000002 | 0x0000000C; // FLASHW_TRAY | FLASHW_TIMERNOFG
        info.uCount = count;
        info.dwTimeout = 0;
        return FlashWindowEx(ref info);
    }
}
'@
    $flashed = 0
    foreach ($p in @(Get-Process -Name $procName -ErrorAction SilentlyContinue)) {
      if ($p.MainWindowHandle -ne 0) {
        try {
          [void][DshNotifierWindowFlash]::Flash([int64]$p.MainWindowHandle, [uint32]$flashCount)
          $flashed = $flashed + 1
        } catch { }
      }
    }
    Write-Output ('flash:' + $flashed)
  } catch {
    Write-Output ('flash-fail: ' + $_.Exception.Message)
  }
}

if ($wantToast -and $appId) {
  try {
    $null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
    $null = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom, ContentType = WindowsRuntime]

    # Attribute order matters only for readability; build the opening tag once.
    $open = '<toast'
    if ($launch -and $scheme -and (Test-Path -LiteralPath $handler)) {
      $open = $open + ' activationType="protocol" launch="' + [System.Security.SecurityElement]::Escape($launch) + '"'
    }
    if ($scenario -eq 'reminder') {
      # A reminder stays on screen and in the notification center until handled.
      $open = $open + ' scenario="reminder" duration="long"'
    }
    $xmlText = $open + '><visual><binding template="ToastGeneric">'
    if ($icon) {
      $xmlText = $xmlText + '<image placement="appLogoOverride" src="' + [System.Security.SecurityElement]::Escape($icon) + '"/>'
    }
    $xmlText = $xmlText + '<text>' + [System.Security.SecurityElement]::Escape($title) + '</text>'
    $xmlText = $xmlText + '<text>' + [System.Security.SecurityElement]::Escape($body) + '</text>'
    $xmlText = $xmlText + '</binding></visual>'
    if ($silent) { $xmlText = $xmlText + '<audio silent="true"/>' }
    $xmlText = $xmlText + '</toast>'

    $xml = New-Object Windows.Data.Xml.Dom.XmlDocument
    $xml.LoadXml($xmlText)
    $toast = New-Object Windows.UI.Notifications.ToastNotification $xml
    if ($tag) {
      $toast.Tag = $tag
      $toast.Group = $group
    }
    $notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId)
    $notifier.Show($toast)
    Write-Output 'toast-ok'
  } catch {
    Write-Output ('toast-fail: ' + $_.Exception.Message)
  }
}

Write-Output 'done'
