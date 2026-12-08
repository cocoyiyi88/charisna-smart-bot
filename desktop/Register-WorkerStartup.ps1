[CmdletBinding(SupportsShouldProcess)]
param()

$ErrorActionPreference = 'Stop'
$project = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$worker = Join-Path $project 'server\watchdog.mjs'
$frontend = Join-Path $project 'dist\index.html'
if (!(Test-Path -LiteralPath $frontend -PathType Leaf)) {
    throw 'Jalankan npm.cmd run build sebelum mendaftarkan worker.'
}

$node = (Get-Command node.exe -ErrorAction Stop).Source
$identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$name = 'Charisna Smart Bot Worker'
if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) {
    throw "Task '$name' sudah ada. Periksa konfigurasi di Task Scheduler."
}
$action = New-ScheduledTaskAction -Execute $node -Argument ('"' + $worker + '"') -WorkingDirectory $project
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $identity
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$task = New-ScheduledTask -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description 'Jalankan worker dashboard lokal Charisna setelah owner masuk ke Windows.'
if ($PSCmdlet.ShouldProcess($name, 'Daftarkan worker pada logon Windows')) {
    Register-ScheduledTask -TaskName $name -InputObject $task | Out-Null
    Write-Output "Task '$name' terdaftar. Mulai lewat Task Scheduler atau masuk kembali ke Windows."
}
