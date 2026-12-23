# Phase 6 smoke: Swagger served fully offline (no CDN), auth rate limiting, token hygiene.
$ErrorActionPreference = 'Stop'
$base = 'http://localhost:3000'
$results = @()
function Check($name, $cond, $detail) {
  $script:results += [pscustomobject]@{ Test = $name; Pass = [bool]$cond; Detail = $detail }
  if ($cond) { "PASS: $name" } else { "FAIL: $name ($detail)" }
}

# --- Swagger is 100% same-origin (works with no internet) ---
$docs = Invoke-WebRequest -Uri "$base/docs" -UseBasicParsing -TimeoutSec 10
Check 'swagger /docs returns HTML' ($docs.StatusCode -eq 200 -and $docs.Content -match 'swagger-ui') "status=$($docs.StatusCode)"
Check 'swagger page has no CDN references' ($docs.Content -notmatch 'cdn\.jsdelivr|unpkg|cdnjs') 'page references external CDN'
foreach ($a in @( @{ p = '/docs-assets/swagger-ui.css'; min = 100000 }, @{ p = '/docs-assets/swagger-ui-bundle.js'; min = 1000000 }, @{ p = '/docs-assets/init.js'; min = 100 } )) {
  $r = Invoke-WebRequest -Uri "$base$($a.p)" -UseBasicParsing -TimeoutSec 10
  Check "swagger asset $($a.p)" ($r.StatusCode -eq 200 -and $r.RawContentLength -gt $a.min) "status=$($r.StatusCode) bytes=$($r.RawContentLength)"
}
$json = Invoke-RestMethod -Uri "$base/docs-json" -TimeoutSec 10
$ops = 0; $json.paths.PSObject.Properties | ForEach-Object { $ops += $_.Value.PSObject.Properties.Name.Count }
Check 'swagger spec has all routes' ($ops -ge 40) "operations=$ops"

# --- Rate limiting: 11th bad login in a minute must be 429 (limit is 10/min/IP) ---
$rand = -join ((48..57) + (97..122) | Get-Random -Count 8 | ForEach-Object { [char]$_ })
$email = "throttle-$rand@paisalog.test"
# register is itself throttled (10/min/IP) — retry until the window clears, never seed silently
$reg = $null; $lastStatus = '?'
for ($t = 1; $t -le 5; $t++) {
  try {
    Invoke-RestMethod -Uri "$base/v1/auth/register" -Method Post -ContentType 'application/json' -Body (@{ email = $email; password = 'Throttle@12345'; name = 'Throttle Seed' } | ConvertTo-Json) | Out-Null
    $reg = $true; break
  } catch {
    if ($_.ErrorDetails.Message -match '"statusCode":\s*(\d+)') { $lastStatus = $Matches[1] }
    Start-Sleep -Seconds 61
  }
}
if (-not $reg) { Check 'seed user registered' $false "register kept failing (last status $lastStatus)"; exit 1 }
$got429 = $false; $codes = @()
for ($i = 1; $i -le 12; $i++) {
  try {
    Invoke-RestMethod -Uri "$base/v1/auth/login" -Method Post -ContentType 'application/json' -Body (@{ email = $email; password = 'WrongPass@12345' } | ConvertTo-Json) | Out-Null
    $codes += 200
  } catch {
    $sc = 0
    if ($_.Exception.Response) { $sc = [int]$_.Exception.Response.StatusCode }
    $codes += $sc
    if ($sc -eq 429) { $got429 = $true; break }
  }
}
Check 'login brute force throttled with 429' $got429 "codes=$(($codes | ForEach-Object { $_ }) -join ',')"
Start-Sleep -Seconds 61  # let the login throttle window expire before the next login from this IP

# --- Token hygiene: refresh rotation still works after purge interval is armed ---
# (re-uses the freshly registered throttle user — smoke scripts must never depend on seeded data)
$login = Invoke-RestMethod -Uri "$base/v1/auth/login" -Method Post -ContentType 'application/json' -Body (@{ email = $email; password = 'Throttle@12345' } | ConvertTo-Json)
$ref = Invoke-RestMethod -Uri "$base/v1/auth/refresh" -Method Post -ContentType 'application/json' -Body (@{ refreshToken = $login.refreshToken } | ConvertTo-Json)
Check 'refresh rotation still works' ($null -ne $ref.accessToken) 'no access token'
try {
  Invoke-RestMethod -Uri "$base/v1/auth/refresh" -Method Post -ContentType 'application/json' -Body (@{ refreshToken = $login.refreshToken } | ConvertTo-Json) | Out-Null
  Check 'replayed refresh rejected' $false 'replay accepted'
} catch {
  Check 'replayed refresh rejected' $true 'rejected'
}

$total = $results.Count; $failed = ($results | Where-Object { -not $_.Pass }).Count
"`n=== PHASE 6 SMOKE RESULTS ==="
$results | Format-Table -AutoSize
"TOTAL: $total  FAILED: $failed"
if ($failed -gt 0) { exit 1 }
