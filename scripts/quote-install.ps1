# Adds (or with -Remove, takes away) the Windows scheduled task that shows the daily quote.
# It looks every 15 minutes while the computer is on; quote.ps1 itself shows at most one a day.
param([switch]$Remove)

$ErrorActionPreference = 'Stop'
$name = 'CrabCrewDailyQuote'

if ($Remove) {
  Unregister-ScheduledTask -TaskName $name -Confirm:$false
  return
}

$script = Join-Path $PSScriptRoot 'quote.ps1'
# conhost --headless keeps a console window from flashing up on each look.
$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File `"$script`""
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddHours(7) -RepetitionInterval (New-TimeSpan -Minutes 15)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Principal $principal `
  -Description 'A crab shows one motivational quote a day.' -Force | Out-Null
