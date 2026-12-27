import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { parseStartup, type RawStartup, type StartupTarget } from './parse'
import type { StartupItem } from '@shared/startup'

const run = promisify(execFile)
const PS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command']

const LIST_SCRIPT = `
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'
$kept = @($env:DS_KEPT -split '\\|' | Where-Object { $_ })
$out = New-Object System.Collections.ArrayList
$base = 'Software\\Microsoft\\Windows\\CurrentVersion'
function Approved($hive, $sub, $name) {
  $v = (Get-ItemProperty -Path "\${hive}:\\$base\\Explorer\\StartupApproved\\$sub" -Name $name).$name
  if ($v) { return ,@($v | Select-Object -First 4 | ForEach-Object { [int]$_ }) } else { return $null }
}
foreach ($d in @(@('HKCU','user','Run','Run'), @('HKLM','machine','Run','Run'), @('HKLM','machine','Run32','WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run'))) {
  $hive = $d[0]
  $path = if ($d[2] -eq 'Run32') { "HKLM:\\Software\\" + $d[3] } else { "\${hive}:\\$base\\Run" }
  $props = Get-ItemProperty -Path $path
  if ($props) { foreach ($p in $props.PSObject.Properties) { if ($p.Name -notlike 'PS*') {
    [void]$out.Add([pscustomobject]@{ source='registry'; scope=$d[1]; name=$p.Name; command=[string]$p.Value; path=$d[2]; approved=(Approved $hive $d[2] $p.Name) }) } } }
}
foreach ($f in @(@('user', "$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs\\Startup", 'HKCU'), @('machine', "$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\StartUp", 'HKLM'))) {
  Get-ChildItem -LiteralPath $f[1] -File | Where-Object { $_.Name -ne 'desktop.ini' } | ForEach-Object {
    [void]$out.Add([pscustomobject]@{ source='folder'; scope=$f[0]; name=$_.Name; command=$_.FullName; path='StartupFolder'; approved=(Approved $f[2] 'StartupFolder' $_.Name) }) }
}
Get-ScheduledTask | Where-Object { $_.TaskPath -notlike '\\Microsoft\\*' -and ($_.Triggers | Where-Object { $_.CimClass.CimClassName -eq 'MSFT_TaskLogonTrigger' }) } | ForEach-Object {
  $a = $_.Actions | Select-Object -First 1
  [void]$out.Add([pscustomobject]@{ source='task'; scope='machine'; name=$_.TaskName; command=("$($a.Execute) $($a.Arguments)").Trim(); path=$_.TaskPath; state=[string]$_.State })
}
Get-CimInstance Win32_Service | Where-Object { ($_.StartMode -eq 'Auto' -or $kept -contains $_.Name) -and $_.PathName -and $_.PathName -notmatch '(?i)\\\\Windows\\\\' -and $_.PathName -notmatch '(?i)svchost' } | ForEach-Object {
  [void]$out.Add([pscustomobject]@{ source='service'; scope='machine'; name=$(if ($_.DisplayName) { $_.DisplayName } else { $_.Name }); command=$_.PathName; path=$_.Name; state=$_.StartMode })
}
ConvertTo-Json -InputObject @($out) -Depth 4 -Compress
`

/** `keptServices`: services DiskSweep switched to manual start, still listed so they can be switched back on. */
export async function listWindowsStartup(keptServices: string[] = []): Promise<{ item: StartupItem; target: StartupTarget }[]> {
  const { stdout } = await run('powershell.exe', [...PS, LIST_SCRIPT], {
    maxBuffer: 32 * 1024 * 1024, windowsHide: true, timeout: 60_000,
    env: { ...process.env, DS_KEPT: keptServices.join('|') }
  })
  const data = JSON.parse(stdout.replace(/^\uFEFF/, '') || '[]') as RawStartup | RawStartup[]
  return parseStartup(Array.isArray(data) ? data : [data])
}

const TOGGLE_SCRIPT = `
$ErrorActionPreference = 'Stop'
$a = $env:DS_ARG | ConvertFrom-Json
$enabled = [bool]$a.enabled
switch ($a.source) {
  { $_ -in 'registry','folder' } {
    $hive = if ($a.scope -eq 'machine') { 'HKLM' } else { 'HKCU' }
    $key = "\${hive}:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\$($a.path)"
    if (-not (Test-Path -LiteralPath $key)) { New-Item -Path $key -Force | Out-Null }
    [byte[]]$bytes = if ($enabled) { 2,0,0,0,0,0,0,0,0,0,0,0 } else { 3,0,0,0 + [BitConverter]::GetBytes([DateTime]::UtcNow.ToFileTimeUtc()) }
    Set-ItemProperty -LiteralPath $key -Name $a.name -Value $bytes -Type Binary
  }
  'task' { if ($enabled) { Enable-ScheduledTask -TaskName $a.name -TaskPath $a.path | Out-Null } else { Disable-ScheduledTask -TaskName $a.name -TaskPath $a.path | Out-Null } }
  'service' { Set-Service -Name $a.path -StartupType $(if ($enabled) { 'Automatic' } else { 'Manual' }) }
  default { throw 'unsupported' }
}
`

/** Values reach PowerShell as JSON in an environment variable, never spliced into the script text. */
export async function setWindowsStartupEnabled(target: StartupTarget, enabled: boolean): Promise<void> {
  await run('powershell.exe', [...PS, TOGGLE_SCRIPT], {
    windowsHide: true,
    timeout: 30_000,
    env: { ...process.env, DS_ARG: JSON.stringify({ ...target, enabled }) }
  })
}
