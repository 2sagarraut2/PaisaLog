# Phase 4 E2E: report series, by-category aggregation, CSV export, drill-down filter, RBAC.
$ErrorActionPreference = 'Stop'
$base = 'http://localhost:3000/v1'
$results = @()
function Check($name, $cond, $detail = '') {
  $script:results += [pscustomobject]@{ Test = $name; Pass = [bool]$cond; Detail = $detail }
  if (-not $cond) { Write-Host "FAIL: $name $detail" } else { Write-Host "PASS: $name" }
}
$stamp = Get-Random

# Fresh user + workspace with known data: 3 expenses across 2 categories + 1 income
$em = "p4-$stamp@example.com"
$reg = Invoke-RestMethod -Uri "$base/auth/register" -Method Post -ContentType 'application/json' `
  -Body (@{ email = $em; password = 'P4test@1234'; name = 'P4 User' } | ConvertTo-Json)
$H = @{ Authorization = "Bearer $($reg.accessToken)" }
$ws = (Invoke-RestMethod -Uri "$base/workspaces" -Headers $H)[0]
$acc = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/accounts" -Method Post -Headers $H -ContentType 'application/json' `
  -Body (@{ name = "P4-Acc"; openingBalance = '100000' } | ConvertTo-Json)
$cats = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/categories?type=EXPENSE" -Headers $H
$c1 = $cats[0].id; $c2 = $cats[1].id
$null = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/transactions" -Method Post -Headers $H -ContentType 'application/json' `
  -Body (@{ kind = 'EXPENSE'; title = 'Curry'; amount = '300.00'; accountId = $acc.id; categoryId = $c1 } | ConvertTo-Json)
$null = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/transactions" -Method Post -Headers $H -ContentType 'application/json' `
  -Body (@{ kind = 'EXPENSE'; title = 'Thali'; amount = '200.00'; accountId = $acc.id; categoryId = $c1 } | ConvertTo-Json)
$null = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/transactions" -Method Post -Headers $H -ContentType 'application/json' `
  -Body (@{ kind = 'EXPENSE'; title = 'Movie'; amount = '500.00'; accountId = $acc.id; categoryId = $c2 } | ConvertTo-Json)
$null = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/transactions" -Method Post -Headers $H -ContentType 'application/json' `
  -Body (@{ kind = 'INCOME'; title = 'Freelance'; amount = '5000.00'; accountId = $acc.id } | ConvertTo-Json)
# A transfer must NEVER appear in report income/expense totals
$acc2 = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/accounts" -Method Post -Headers $H -ContentType 'application/json' `
  -Body (@{ name = "P4-Acc2"; openingBalance = '0' } | ConvertTo-Json)
$null = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/transfers" -Method Post -Headers $H -ContentType 'application/json' `
  -Body (@{ fromAccountId = $acc.id; toAccountId = $acc2.id; amount = '9999.00'; idempotencyKey = "p4-$stamp" } | ConvertTo-Json)

# --- 1. Series: exact month bucket, BigInt-exact totals, transfer excluded ---
$series = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/reports/series?months=3" -Headers $H
Check 'series has 3 month buckets' (@($series).Count -eq 3)
$thisMonth = $series[-1]
Check 'series month is current (UTC)' ($thisMonth.month -eq ((Get-Date).ToUniversalTime().ToString('yyyy-MM'))) "month=$($thisMonth.month)"
Check 'series expense exact (1000.00 => 100000p)' ($thisMonth.expensePaise -eq '100000') "exp=$($thisMonth.expensePaise)"
Check 'series income exact (5000.00 => 500000p)' ($thisMonth.incomePaise -eq '500000') "inc=$($thisMonth.incomePaise)"
Check 'series net exact' ($thisMonth.netPaise -eq '400000') "net=$($thisMonth.netPaise)"

# --- 2. By-category: totals + shares, transfer excluded ---
$from = (Get-Date).ToUniversalTime().ToString('yyyy-MM-01T00:00:00.000Z')
$to = (Get-Date).ToUniversalTime().AddDays(2).ToString('yyyy-MM-ddT00:00:00.000Z')
$bc = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/reports/by-category?from=$from&to=$to&kind=EXPENSE" -Headers $H
$bc = @($bc)
Check 'by-category has 2 categories' ($bc.Count -eq 2) "n=$($bc.Count)"
$e1 = $bc | Where-Object { $_.categoryId -eq $c1 }
Check 'c1 has 500.00 (50000p, 50%)' ($e1.amountPaise -eq '50000' -and $e1.pct -eq 50) "amt=$($e1.amountPaise) pct=$($e1.pct)"
$sumPct = ($bc | Measure-Object -Property pct -Sum).Sum
Check 'shares sum to 100' ($sumPct -eq 100) "sum=$sumPct"

# --- 3. Drill-down: transactions filtered by categoryId ---
$drill = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/transactions?categoryId=$c1" -Headers $H
Check 'drilldown returns only c1 items' (@($drill.items).Count -eq 2 -and (@($drill.items) | Where-Object { $_.categoryId -ne $c1 }).Count -eq 0) "n=$(@($drill.items).Count)"

# --- 4. CSV export: BOM, header, exact rows, amount formatting ---
$csv = Invoke-WebRequest -Uri "$base/workspaces/$($ws.id)/export/transactions.csv?from=$from&to=$to" -Headers $H -UseBasicParsing
$text = $csv.Content
Check 'csv content-type' ($csv.Headers['Content-Type'] -like 'text/csv*')
Check 'csv has UTF-8 BOM' ($text.Length -gt 0 -and $text[0] -eq [char]0xFEFF)
$lines = $text -split "`r`n"
Check 'csv header row' ($lines[0].Trim([char]0xFEFF) -eq 'Date,Kind,Title,Category,Accounts,Amount,Status') "h=$($lines[0].Substring(0,[Math]::Min(40,$lines[0].Length)))"
$curry = $lines | Where-Object { $_ -like '*Curry*' }
Check 'csv row exact amount 300.00' ($curry -like '*EXPENSE,Curry,*,*,300.00,POSTED*') "row=$curry"
$txRows = @($lines | Where-Object { $_ -match '^202\d-\d\d-\d\d,' })
Check 'csv has exactly 5 in-range rows' ($txRows.Count -eq 5) "rows=$($txRows.Count)"

# --- 5. RBAC: Member has reports:view but NOT reports:export ---
$memberEmail = "p4m-$stamp@example.com"
$inv = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/members/invite" -Method Post -Headers $H -ContentType 'application/json' `
  -Body (@{ email = $memberEmail } | ConvertTo-Json)
$memReg = Invoke-RestMethod -Uri "$base/auth/register" -Method Post -ContentType 'application/json' `
  -Body (@{ email = $memberEmail; password = 'P4m@12345'; name = 'P4 Member' } | ConvertTo-Json)
$MH = @{ Authorization = "Bearer $($memReg.accessToken)" }
$null = Invoke-RestMethod -Uri "$base/invitations/accept" -Method Post -Headers $MH -ContentType 'application/json' `
  -Body (@{ token = $inv.token } | ConvertTo-Json)
$null = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/reports/series?months=3" -Headers $MH
Check 'member can view reports' $true
$denied = $false
try {
  $null = Invoke-WebRequest -Uri "$base/workspaces/$($ws.id)/export/transactions.csv" -Headers $MH -UseBasicParsing
} catch { $denied = $_.Exception.Response.StatusCode.value__ -eq 403 }
Check 'member CSV export blocked 403' $denied

Write-Host "`n=== PHASE 4 SMOKE RESULTS ==="
$results | Format-Table -AutoSize
$failed = @($results | Where-Object { -not $_.Pass }).Count
Write-Host ("TOTAL: {0}  FAILED: {1}" -f $results.Count, $failed)
