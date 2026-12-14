$ErrorActionPreference = 'Stop'
try {
    $root = Split-Path -Parent $PSScriptRoot
    Set-Location -LiteralPath $root
    $candidates = @()
    foreach ($rel in @('runtime\python\python.exe','runtime\python.exe','.runtime\python\python.exe','python\python.exe','.venv\Scripts\python.exe')) {
        $p = Join-Path $root $rel
        if (Test-Path -LiteralPath $p -PathType Leaf) { $candidates += @{Exe=$p; Prefix=@()} }
    }
    foreach ($name in @('py.exe','python.exe','python3.exe')) {
        foreach ($cmd in @(Get-Command $name -CommandType Application -All -ErrorAction SilentlyContinue)) {
            if ($cmd.Source -like '*\Microsoft\WindowsApps\*') { continue }
            $prefix = @()
            if ($name -eq 'py.exe') { $prefix = @('-3') }
            $candidates += @{Exe=$cmd.Source; Prefix=$prefix}
        }
    }
    foreach ($base in @("$env:LOCALAPPDATA\Programs\Python","$env:ProgramFiles","${env:ProgramFiles(x86)}")) {
        if (-not (Test-Path -LiteralPath $base -PathType Container)) { continue }
        foreach ($dir in @(Get-ChildItem -LiteralPath $base -Directory -Filter 'Python*' -ErrorAction SilentlyContinue | Sort-Object Name -Descending)) {
            $p = Join-Path $dir.FullName 'python.exe'
            if (Test-Path -LiteralPath $p -PathType Leaf) { $candidates += @{Exe=$p; Prefix=@()} }
        }
    }
    foreach ($registry in @('HKCU:\Software\Python\PythonCore','HKLM:\Software\Python\PythonCore','HKLM:\Software\WOW6432Node\Python\PythonCore')) {
        foreach ($entry in @(Get-ChildItem -LiteralPath $registry -ErrorAction SilentlyContinue)) {
            $key = Get-Item -LiteralPath ($entry.PSPath + '\InstallPath') -ErrorAction SilentlyContinue
            if ($null -eq $key) { continue }
            $p = $key.GetValue('ExecutablePath')
            if (-not $p -and $key.GetValue('')) { $p = Join-Path ($key.GetValue('')) 'python.exe' }
            if ($p -and (Test-Path -LiteralPath $p -PathType Leaf)) { $candidates += @{Exe=$p; Prefix=@()} }
        }
    }
    $selected = $null
    foreach ($candidate in $candidates) {
        $exe = $candidate.Exe
        $prefix = $candidate.Prefix
        try {
            & $exe @prefix -c "import sys, sqlite3; sys.exit(0 if sys.version_info >= (3, 11) else 1)" 2>$null | Out-Null
            if ($LASTEXITCODE -eq 0) { $selected = $candidate; break }
        } catch { continue }
    }
    if ($null -eq $selected) { throw 'Python 3.11+ with SQLite was not found. Install Python or place it in runtime\python\python.exe.' }
    $exe = $selected.Exe
    $prefix = $selected.Prefix
    Write-Host "Python: $exe"
    $env:PYTHONUTF8 = '1'
    & $exe @prefix -m backend.supervisor
    exit $LASTEXITCODE
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
