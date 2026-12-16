# Adds (or with -Remove, takes away) the Windows scheduled task that shows the daily quote.
# Nothing polls: Windows starts quote.ps1 at 7 am, or as soon after as the computer is on, and
# when you sign in or unlock it. quote.ps1 itself shows at most one a day.
param([switch]$Remove)

$ErrorActionPreference = 'Stop'
$name = 'CrabCrewDailyQuote'

if ($Remove) {
  Unregister-ScheduledTask -TaskName $name -Confirm:$false
  return
}

$script = Join-Path $PSScriptRoot 'quote.ps1'
$user = "$env:USERDOMAIN\$env:USERNAME"
# conhost --headless keeps a console window from flashing up.
$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File `"$script`""
$unlockClass = Get-CimClass -Namespace Root/Microsoft/Windows/TaskScheduler -ClassName MSFT_TaskSessionStateChangeTrigger
$triggers = @(
  (New-ScheduledTaskTrigger -Daily -At '07:00'),
  (New-ScheduledTaskTrigger -AtLogOn -User $user),
  (New-CimInstance -CimClass $unlockClass -ClientOnly -Property @{ StateChange = [uint32]8; UserId = $user })
)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero)
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive
Register-ScheduledTask -TaskName $name -Action $action -Trigger $triggers -Settings $settings -Principal $principal `
  -Description 'A crab shows one motivational quote a day.' -Force | Out-Null
