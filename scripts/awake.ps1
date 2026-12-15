# Keeps Windows from going to sleep while it runs. Run as:
#   awake.ps1 <name> [maxSeconds]
# It stops when the file "crab-crew-awake-<name>.stop" appears in the temp folder, or after
# maxSeconds (default 540), so nothing can hold the computer awake forever by accident.
# Sleep is held only; the screen may still switch off.

param(
  [Parameter(Mandatory = $true)][string]$Name,
  [int]$MaxSeconds = 540
)

$ErrorActionPreference = 'Stop'
Add-Type -Name Power -Namespace Crab -MemberDefinition @'
[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);
'@

$stop = Join-Path $env:TEMP ('crab-crew-awake-' + ($Name -replace '[^\w-]', '') + '.stop')
$ES_CONTINUOUS = [uint32]2147483648
$ES_SYSTEM_REQUIRED = [uint32]1

# The setting belongs to this thread, which stays here until it's time to stop.
if ([Crab.Power]::SetThreadExecutionState($ES_CONTINUOUS -bor $ES_SYSTEM_REQUIRED) -eq 0) {
  throw 'Windows refused to hold the computer awake.'
}
[Console]::Out.WriteLine('holding')
try {
  $until = (Get-Date).AddSeconds($MaxSeconds)
  # A plain file check every 2 seconds is all the waiting needs.
  while ((Get-Date) -lt $until -and -not [System.IO.File]::Exists($stop)) { Start-Sleep -Seconds 2 }
} finally {
  [void][Crab.Power]::SetThreadExecutionState($ES_CONTINUOUS)
}
