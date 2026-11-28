# Starts a SEPARATE test stack (API :5099 on the TEST database + Vite :5199), runs one browser-check script
# against it, then stops only those two ports. Your own `npm run dev` (5000 / 5173) is never touched.
#   powershell -File e2e/run-test-stack.ps1 e2e/responsive.mjs [extra args for the script]
# Needs: Docker running (PostgreSQL + Redis), the test database migrated (`npm test` does it), Google Chrome.
param([Parameter(Mandatory = $true)][string]$Script, [string]$Extra = '')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $PSScriptRoot '.out'
New-Item -ItemType Directory -Force $out | Out-Null

foreach ($port in 5099, 5199) {
  if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw "port $port is already in use: stop the old test stack first" }
}
$env:PORT = '5099'
$api = Start-Process -FilePath 'node' -ArgumentList '--env-file-if-exists=.env', '--env-file-if-exists=.env.test', 'src/index.js' -WorkingDirectory (Join-Path $root 'server') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $out 'api.log') -RedirectStandardError (Join-Path $out 'api.err.log')
Remove-Item Env:PORT
$env:API_URL = 'http://localhost:5099'
$web = Start-Process -FilePath 'npx.cmd' -ArgumentList 'vite', '--port', '5199', '--strictPort' -WorkingDirectory (Join-Path $root 'client') -WindowStyle Hidden -PassThru
Remove-Item Env:API_URL

$code = 1
try {
  $ready = $false
  for ($i = 0; $i -lt 60 -and -not $ready; $i++) {
    Start-Sleep -Milliseconds 500
    try { if ((Invoke-RestMethod 'http://localhost:5199/api/health' -TimeoutSec 2).status -eq 'ok') { $ready = $true } } catch {}
  }
  if (-not $ready) { throw 'the test stack did not start (is Docker running? see e2e/.out/api.err.log)' }
  if ($Extra) { node $Script $Extra } else { node $Script }
  $code = $LASTEXITCODE
} finally {
  foreach ($port in 5099, 5199) {
    (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue).OwningProcess | Sort-Object -Unique | ForEach-Object { Stop-Process -Id $_ -Force -Confirm:$false -ErrorAction SilentlyContinue }
  }
  Stop-Process -Id $api.Id, $web.Id -Force -Confirm:$false -ErrorAction SilentlyContinue
}
exit $code
