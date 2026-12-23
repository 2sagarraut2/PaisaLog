# End-to-end smoke test of PaisaLog financial integrity rules (PS 5.1 compatible).
$ErrorActionPreference = 'Stop'
$base = 'http://localhost:3000/v1'
$results = @()

function Check($name, $cond, $detail = '') {
  $script:results += [pscustomobject]@{ Test = $name; Pass = [bool]$cond; Detail = $detail }
  if (-not $cond) { Write-Host "FAIL: $name $detail" } else { Write-Host "PASS: $name" }
}

# 1. Login (seeded demo user)
$login = Invoke-RestMethod -Uri "$base/auth/login" -Method Post -ContentType 'application/json' `
  -Body (@{ email = 'demo@paisalog.app'; password = 'Demo@1234' } | ConvertTo-Json)
$H = @{ Authorization = "Bearer $($login.accessToken)" }
Check 'login returns access token' ($login.accessToken.Length -gt 20)

$ws = (Invoke-RestMethod -Uri "$base/workspaces" -Headers $H)[0]
Check 'workspace provisioned' ($null -ne $ws.id) $ws.name

# 2. Accounts + baseline balances
$accounts = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/accounts" -Headers $H
$acc = $accounts[0]; $accB = $accounts[1]
$before = [bigint]$acc.currentBalance

# 3. Expense posts and reduces the account balance by exactly 4550 paise
$exp = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/transactions" -Method Post -Headers $H -ContentType 'application/json' `
  -Body (@{ kind = 'EXPENSE'; title = 'Smoke chai'; amount = '45.50'; accountId = $acc.id } | ConvertTo-Json)
$acc2 = (Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/accounts" -Headers $H) | Where-Object id -eq $acc.id
$delta45 = [bigint]4550
Check 'expense debits exact paise (4550)' (([bigint]$acc2.currentBalance) -eq ($before - $delta45)) "balance=$($acc2.currentBalance)"

# 4. Transfer is atomic: both balances move by exactly 50000 paise
$b1 = [bigint]$acc2.currentBalance; $b2 = [bigint]$accB.currentBalance
$trfBody = @{ fromAccountId = $acc.id; toAccountId = $accB.id; amount = '500.00'; idempotencyKey = "smoke-$(Get-Random)" } | ConvertTo-Json
$trf = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/transfers" -Method Post -Headers $H -ContentType 'application/json' -Body $trfBody
$accts = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/accounts" -Headers $H
$a1 = [bigint](($accts | Where-Object id -eq $acc.id).currentBalance)
$a2 = [bigint](($accts | Where-Object id -eq $accB.id).currentBalance)
$d500 = [bigint]50000
Check 'transfer debits source 50000p' ($a1 -eq ($b1 - $d500)) "a1=$a1"
Check 'transfer credits dest 50000p'  ($a2 -eq ($b2 + $d500)) "a2=$a2"

# 5. Idempotency: replaying the same key returns the SAME transfer, no double-post
$replay = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/transfers" -Method Post -Headers $H -ContentType 'application/json' -Body $trfBody
$accts2 = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/accounts" -Headers $H
$a1rObj = $accts2 | Where-Object { $_.id -eq $acc.id }
$a1r = [bigint]$a1rObj.currentBalance
Check 'idempotent replay returns same tx id' ($replay.id -eq $trf.id) "same=$($replay.id -eq $trf.id)"
Check 'idempotent replay: balance unchanged' ($a1r -eq $a1) "a1r=$a1r"

# 6. Bad split (60 of 100) rejected with 400
$bad = $false
try {
  $null = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/transactions" -Method Post -Headers $H -ContentType 'application/json' `
    -Body (@{ kind = 'EXPENSE'; title = 'Bad split'; amount = '100.00'; accountId = $acc.id; splits = @(@{ amount = '60.00' }) } | ConvertTo-Json -Depth 5)
} catch { $bad = $_.Exception.Response.StatusCode.value__ -eq 400 }
Check 'bad split sum rejected 400' $bad

# 7. Valid splits accepted (180+50+20 = 250)
$cats = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/categories?type=EXPENSE" -Headers $H
$c1 = $cats[0].id; $c2 = $cats[1].id
$splitBody = @{ kind = 'EXPENSE'; title = 'Supermarket split'; amount = '250.00'; accountId = $acc.id; splits = @(
  @{ categoryId = $c1; amount = '180.00' }, @{ categoryId = $c2; amount = '50.00' }, @{ categoryId = $c1; amount = '20.00' }
) } | ConvertTo-Json -Depth 5
$splitTx = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/transactions" -Method Post -Headers $H -ContentType 'application/json' -Body $splitBody
Check 'valid split (180+50+20=250) accepted' ($splitTx.splits.Count -eq 3)

# 8. Reversal restores exactly the original amount; baseline taken AFTER all prior postings
$revBaselineObj = (Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/accounts" -Headers $H) | Where-Object { $_.id -eq $acc.id }
$revBaseline = [bigint]$revBaselineObj.currentBalance
$null = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/transactions/$($exp.id)/reverse" -Method Post -Headers $H
$revAccts = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/accounts" -Headers $H
$bAfterRevObj = $revAccts | Where-Object { $_.id -eq $acc.id }
$bAfterRev = [bigint]$bAfterRevObj.currentBalance
Check 'reversal restores exactly +4550p' ($bAfterRev -eq ($revBaseline + $delta45)) "baseline=$revBaseline after=$bAfterRev"

# 9. Summary aggregates exist and transfer is not counted as expense
$sum = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/summary" -Headers $H
Check 'summary has monthly aggregates' ($null -ne $sum.monthIncomePaise -and $null -ne $sum.monthExpensePaise) "exp=$($sum.monthExpensePaise) inc=$($sum.monthIncomePaise)"
$txPage = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/transactions?kind=TRANSFER" -Headers $H
Check 'transfer stored with kind TRANSFER' ($txPage.items[0].kind -eq 'TRANSFER')

Write-Host "`n=== SMOKE RESULTS ==="
$results | Format-Table -AutoSize
$failed = @($results | Where-Object { -not $_.Pass }).Count
Write-Host ("TOTAL: {0}  FAILED: {1}" -f $results.Count, $failed)
