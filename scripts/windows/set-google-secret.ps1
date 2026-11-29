# ASCII-only for Windows PowerShell 5.1. The secret never enters process argv.
$ErrorActionPreference = "Stop"
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot "..\.."))
$node = (Get-Command node.exe -ErrorAction Stop).Source
$helper = Join-Path $root "scripts\set-env.mjs"

function Set-PrivateEnv([string]$name, [string]$value) {
    $info = New-Object System.Diagnostics.ProcessStartInfo
    $info.FileName = $node
    $info.Arguments = '"' + $helper + '" ' + $name
    $info.WorkingDirectory = $root
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardInput = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = $info
    try {
        [void]$process.Start()
        $process.StandardInput.Write($value)
        $process.StandardInput.Close()
        if (-not $process.WaitForExit(15000)) {
            $process.Kill()
            throw "Environment update timed out. No credential is shown."
        }
        if ($process.ExitCode -ne 0) {
            throw "Could not update .env. Check file permissions; no credential is shown."
        }
    } finally {
        $process.Dispose()
    }
}

if (-not (Test-Path -LiteralPath (Join-Path $root ".env"))) {
    throw ".env is missing. Complete local setup first."
}
Write-Host "Rotate the exposed client secret in Google Cloud before continuing."
Write-Host "Paste the NEW secret below. It will not be displayed or added to command history."
$secret = Read-Host "New Google client secret" -AsSecureString
$buffer = [IntPtr]::Zero
$plain = $null
try {
    $buffer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($buffer)
    if ($plain -notmatch "^GOCSPX-[A-Za-z0-9_-]{20,}$") {
        throw "The value does not look like a Google OAuth client secret."
    }
    # Keep login fail-closed even if saving the secret subsequently fails.
    Set-PrivateEnv "GOOGLE_LOGIN_ENABLED" "0"
    Set-PrivateEnv "GOOGLE_CLIENT_SECRET" $plain
    Write-Host "Saved GOOGLE_CLIENT_SECRET to .env without displaying it."
    Write-Host "Google Login remains disabled. Approve and verify the identity migration before enabling it."
} finally {
    $plain = $null
    if ($buffer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($buffer)
    }
    if ($secret) { $secret.Dispose() }
}
