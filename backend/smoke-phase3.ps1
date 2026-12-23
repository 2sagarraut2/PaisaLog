# Phase 3 E2E: budget thresholds + notifications, recurring posting, goals, budgets RBAC.
$ErrorActionPreference = 'Stop'
$base = 'http://localhost:3000/v1'
$results = @()
function Check($name, $cond, $detail = '') {
  $script:results += [pscustomobject]@{ Test = $name; Pass = [bool]$cond; Detail = $detail }
  if (-not $cond) { Write-Host "FAIL: $name $detail" } else { Write-Host "PASS: $name" }
}
$stamp = Get-Random

# Fresh user+workspace with a big opening balance
$em = "p3-$stamp@example.com"
$reg = Invoke-RestMethod -Uri "$base/auth/register" -Method Post -ContentType 'application/json' `
  -Body (@{ email = $em; password = 'P3test@1234'; name = 'P3 User' } | ConvertTo-Json)
$H = @{ Authorization = "Bearer $($reg.accessToken)" }
$ws = (Invoke-RestMethod -Uri "$base/workspaces" -Headers $H)[0]
$acc = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/accounts" -Method Post -Headers $H -ContentType 'application/json' `
  -Body (@{ name = "P3-Acc-$stamp"; openingBalance = '500000' } | ConvertTo-Json)

# --- Budgets ---
# Budget: overall 20000/mo with thresholds [25,50,90,100]; category food 1000/mo [100]
$bAll = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/budgets" -Method Post -Headers $H -ContentType 'application/json' `
  -Body (@{ name = 'Monthly total'; amount = '20000'; thresholdPcts = @(25, 50) } | ConvertTo-Json)
Check 'budget created' ($bAll.id.Length -gt 10)
$st0 = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/budgets/status" -Headers $H
$mine0 = $st0 | Where-Object { $_.id -eq $bAll.id }
Check 'daily recommendation is integer paise' ($mine0.dailyRecommendPaise -match '^\d+$') "rec=$($mine0.dailyRecommendPaise)"

# Spend 55% -> expect 25 and 50 alerts, none above
$null = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/transactions" -Method Post -Headers $H -ContentType 'application/json' `
  -Body (@{ kind = 'EXPENSE'; title = 'Big shop'; amount = '11000'; accountId = $acc.id } | ConvertTo-Json)
$st1 = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/budgets/status" -Headers $H
$mine1 = $st1 | Where-Object { $_.id -eq $bAll.id }
Check 'spent/pct computed exactly' ($mine1.spentPaise -eq '1100000' -and $mine1.pct -eq 55) "spent=$($mine1.spentPaise) pct=$($mine1.pct)"
$n1 = Invoke-RestMethod -Uri "$base/notifications" -Headers $H
$alerts1 = @($n1 | Where-Object { $_.kind -eq 'budget.threshold' })
$titles = ($alerts1.title | Sort-Object) -join '|'
Check 'threshold alerts = {25,50}' ($alerts1.Count -eq 2 -and $titles -match 'Budget at 25%' -and $titles -match 'Budget at 50%') "count=$($alerts1.Count) titles=$titles"

# Call status again -> NO duplicate alerts (dedupe by unique constraint)
$null = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/budgets/status" -Headers $H
$n2 = Invoke-RestMethod -Uri "$base/notifications" -Headers $H
Check 'alerts deduped on repeat status' (@($n2 | Where-Object { $_.kind -eq 'budget.threshold' }).Count -eq 2)

# --- Recurring ---
# Rule due yesterday; first run posts, second run posts nothing (double protection).
$yest = (Get-Date).AddDays(-1).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
$rule = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/recurring" -Method Post -Headers $H -ContentType 'application/json' `
  -Body (@{ kind = 'EXPENSE'; title = "Rent-$stamp"; amount = '15000'; accountId = $acc.id; frequency = 'MONTHLY'; nextRunAt = $yest } | ConvertTo-Json)
$run1 = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/recurring/run" -Method Post -Headers $H
Check 'due recurring posts exactly once' ($run1.postedCount -eq 1) "posted=$($run1.postedCount)"
$run2 = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/recurring/run" -Method Post -Headers $H
Check 'second run posts nothing' ($run2.postedCount -eq 0) "posted=$($run2.postedCount)"
$rentBal = (Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/accounts" -Headers $H) | Where-Object { $_.id -eq $acc.id }
$expected = 50000000 - 1100000 - 1500000
Check 'recurring debit exact in balance' ($rentBal.currentBalance -eq "$expected") "bal=$($rentBal.currentBalance) want=$expected"
$rules = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/recurring" -Headers $H
$rentRule = $rules | Where-Object { $_.id -eq $rule.id }
Check 'rule rolled to next month' ([datetime]$rentRule.nextRunAt -gt (Get-Date)) "next=$($rentRule.nextRunAt)"

# --- Goals ---
$goal = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/goals" -Method Post -Headers $H -ContentType 'application/json' `
  -Body (@{ name = 'Emergency fund'; target = '200000' } | ConvertTo-Json)
$gl = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/goals/$($goal.id)/contribute" -Method Post -Headers $H -ContentType 'application/json' `
  -Body (@{ amount = '50000.50'; note = 'first' } | ConvertTo-Json)
$gl = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/goals/$($goal.id)/contribute" -Method Post -Headers $H -ContentType 'application/json' `
  -Body (@{ amount = '0.50' } | ConvertTo-Json)
$g = $gl | Where-Object { $_.id -eq $goal.id }
Check 'goal sums paise exactly' ($g.savedPaise -eq '5000100' -and $g.pct -eq 25) "saved=$($g.savedPaise) pct=$($g.pct)"

# --- Budgets RBAC ---
$memberEmail = "p3m-$stamp@example.com"
$inv = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/members/invite" -Method Post -Headers $H -ContentType 'application/json' `
  -Body (@{ email = $memberEmail } | ConvertTo-Json)
$memReg = Invoke-RestMethod -Uri "$base/auth/register" -Method Post -ContentType 'application/json' `
  -Body (@{ email = $memberEmail; password = 'P3m@12345'; name = 'P3 Member' } | ConvertTo-Json)
$MH = @{ Authorization = "Bearer $($memReg.accessToken)" }
$null = Invoke-RestMethod -Uri "$base/invitations/accept" -Method Post -Headers $MH -ContentType 'application/json' `
  -Body (@{ token = $inv.token } | ConvertTo-Json)
# budgets:view is in the default Member set -> readable
$null = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/budgets/status" -Headers $MH
Check 'member can view budgets (default perms)' $true
$denied = $false
try {
  $null = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/budgets" -Method Post -Headers $MH -ContentType 'application/json' `
    -Body (@{ name = 'sneaky'; amount = '100' } | ConvertTo-Json)
} catch { $denied = $_.Exception.Response.StatusCode.value__ -eq 403 }
Check 'member cannot manage budgets 403' $denied

Write-Host "`n=== PHASE 3 SMOKE RESULTS ==="
$results | Format-Table -AutoSize
$failed = @($results | Where-Object { -not $_.Pass }).Count
Write-Host ("TOTAL: {0}  FAILED: {1}" -f $results.Count, $failed)
