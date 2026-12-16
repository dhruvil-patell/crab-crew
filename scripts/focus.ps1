# Brings the window a chat is running in to the front, so you can see what is happening.
#   focus.ps1 <desktop|terminal> [hint]
# "desktop" is the Claude desktop app, shown again if it is tucked away in the tray.
# "terminal" is a terminal window: the one whose title holds the hint (the chat's name or
# folder) if there is one, else the first one found.
# Prints the window it raised, or "none" and exits 1 when there is no such window.

param(
  [string]$Surface = 'desktop',
  [string]$Hint = ''
)

$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
namespace CrabFocus {
  public static class Native {
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, int flags, UIntPtr extra);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    // The main window of an Electron app: a titled Chrome_WidgetWin_1, shown or tucked away in the tray.
    public static IntPtr MainWindow(uint[] pids) {
      IntPtr found = IntPtr.Zero;
      EnumWindows((h, l) => {
        uint pid; GetWindowThreadProcessId(h, out pid);
        if (Array.IndexOf(pids, pid) < 0) return true;
        var c = new StringBuilder(64); GetClassName(h, c, 64);
        var t = new StringBuilder(64); GetWindowText(h, t, 64);
        if (c.ToString() == "Chrome_WidgetWin_1" && t.Length > 0) { found = h; return false; }
        return true;
      }, IntPtr.Zero);
      return found;
    }
  }
}
'@

# This script is started hidden, and Windows then applies "hidden" to the first window it asks
# to show, whatever it asked for. Spend that on an empty window of our own, or Claude gets hidden.
Add-Type -AssemblyName System.Windows.Forms
$spare = New-Object System.Windows.Forms.NativeWindow
$spare.CreateHandle((New-Object System.Windows.Forms.CreateParams))
[void][CrabFocus.Native]::ShowWindow($spare.Handle, 0)
$spare.DestroyHandle()

# The desktop app: its main window, which stays alive but hidden while the app sits in the tray.
if ($Surface -ne 'terminal') {
  $pids = [uint32[]]@(Get-Process -Name 'claude' -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -like '*WindowsApps*Claude*' -or $_.Path -like '*\Claude\*' } | ForEach-Object { $_.Id })
  $h = if ($pids.Count) { [CrabFocus.Native]::MainWindow($pids) } else { [IntPtr]::Zero }
  if ($h -eq [IntPtr]::Zero) {
    [Console]::Out.WriteLine('none')
    exit 1
  }
  # 9 brings it back from minimized; 5 shows it if it was hidden.
  [void][CrabFocus.Native]::ShowWindow($h, $(if ([CrabFocus.Native]::IsIconic($h)) { 9 } else { 5 }))
  [CrabFocus.Native]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
  [CrabFocus.Native]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
  [void][CrabFocus.Native]::SetForegroundWindow($h)
  [Console]::Out.WriteLine('Claude app: ' + $(if ([CrabFocus.Native]::IsWindowVisible($h)) { 'shown' } else { 'still hidden' }))
  exit 0
}

$names = if ($Surface -eq 'terminal') {
  @('WindowsTerminal', 'wt', 'powershell', 'pwsh', 'cmd', 'conhost', 'alacritty', 'wezterm-gui', 'mintty', 'Code')
} else {
  @()
}

# Only processes that own a titled window count: the app's helper processes and a CLI's own process have none.
$windows = @(Get-Process -Name $names -ErrorAction SilentlyContinue |
  Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -and $_.Id -ne $PID })

$pick = $null
if ($Hint) {
  $pick = $windows | Where-Object { $_.MainWindowTitle -like "*$Hint*" } | Select-Object -First 1
}
if (-not $pick) { $pick = $windows | Select-Object -First 1 }
if (-not $pick) {
  [Console]::Out.WriteLine('none')
  exit 1
}

$h = $pick.MainWindowHandle
if ([CrabFocus.Native]::IsIconic($h)) { [void][CrabFocus.Native]::ShowWindow($h, 9) }
# Windows only lets the program being used take the front. A tap on Alt first lets this one.
[CrabFocus.Native]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
[CrabFocus.Native]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
[void][CrabFocus.Native]::SetForegroundWindow($h)
[Console]::Out.WriteLine($pick.ProcessName + ': ' + $pick.MainWindowTitle)
