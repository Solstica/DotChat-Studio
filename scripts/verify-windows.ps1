param([Parameter(Mandatory=$true)][string]$HostRoot, [switch]$Install)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
function RunNode([string[]]$Arguments) {
    & node @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Node validation failed ($LASTEXITCODE)" }
}
Push-Location $repo
try {
    & npm.cmd test
    if ($LASTEXITCODE -ne 0) { throw 'Offline regression failed' }
    RunNode @('studio.cjs','doctor',$HostRoot)
    if ($Install) { RunNode @('studio.cjs','install',$HostRoot) }
    RunNode @('studio.cjs','verify',$HostRoot)
    if ($Install) {
        RunNode @('tests/workspace/v71-host-test.cjs',$HostRoot)
        RunNode @('tests/workspace/v71-zip-regression.cjs',$HostRoot)
    }
} finally { Pop-Location }
