# A small box to type a message in, to be sent to a chat once it is free.
# Reads JSON on stdin: { "chat": "..." }. Prints the message as a JSON string, ASCII only,
# or nothing when the box is cancelled or left empty. Ctrl+Enter queues it; Esc cancels.
# Built to appear fast: no compiled helper, and the box glides in instead of snapping on.

$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
$data = [Console]::In.ReadToEnd() | ConvertFrom-Json

Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
Add-Type -AssemblyName System.Windows.Forms

# Compiling the little keyboard helper takes a third of a second, so it happens on a second
# thread while the box is built. The type lands in the process, where the main thread finds it.
$helper = [powershell]::Create()
[void]$helper.AddScript(@'
Add-Type -Name Native -Namespace CrabQueue -MemberDefinition @"
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h);
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, int flags, System.UIntPtr extra);
"@
'@)
$compiling = $helper.BeginInvoke()
. (Join-Path $PSScriptRoot 'queuebox.ps1')

New-QueueBox ([string]$data.chat)
[void]$compiling.AsyncWaitHandle.WaitOne(3000)
$text = Show-QueueBox ([CrabQueue.Native])
if ($text) { [Console]::Out.WriteLine((ConvertTo-AsciiJson $text)) }
