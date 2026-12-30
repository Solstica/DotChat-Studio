param([Parameter(Mandatory=$true)][string]$HostRoot, [switch]$Install)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$HostRoot = (Resolve-Path $HostRoot).Path
function RunNode([string[]]$Arguments) {
    & node @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Node validation failed ($LASTEXITCODE)" }
}
function ReadStudioStatus([string]$Command) {
    $out = & node studio.cjs $Command $HostRoot
    if ($LASTEXITCODE -ne 0) { throw "Studio $Command failed ($LASTEXITCODE)" }
    $state = ($out -join [Environment]::NewLine) | ConvertFrom-Json
    Write-Host ($state | ConvertTo-Json -Depth 3)
    return $state
}
Push-Location $repo
try {
    RunNode @('--version')
    & git --version
    if ($LASTEXITCODE -ne 0) { throw 'Git not available' }
    $env:V10_TEST_HOST = $HostRoot
    & npm.cmd test
    if ($LASTEXITCODE -ne 0) { throw 'Offline regression failed' }
    $doctor = ReadStudioStatus 'doctor'
    if ($Install) {
        Write-Host 'Stop all DotChat Studio host/bridge processes before applying the upgrade.'
        RunNode @('studio.cjs','install',$HostRoot)
    }
    $verified = ReadStudioStatus 'verify'
    if ($verified.state -ne 'v10-installed') {
        throw "This host has not been upgraded to this V10 package: $($verified.state). Stop client; use -Install or run update first."
    }
    RunNode @('--test','tests/v10/install.test.cjs')
    if ($Install) {
        RunNode @('tests/workspace/v71-host-test.cjs',$HostRoot)
        RunNode @('tests/workspace/v71-zip-regression.cjs',$HostRoot)
    }
} finally { Remove-Item Env:V10_TEST_HOST -ErrorAction SilentlyContinue; Pop-Location }
