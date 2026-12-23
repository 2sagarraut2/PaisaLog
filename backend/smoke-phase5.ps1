# Phase 5 E2E: natural-language parse (read-only), receipt stub, credit-card statement math.
$ErrorActionPreference = 'Stop'
$base = 'http://localhost:3000/v1'
$results = @()
function Check($name, $cond, $detail = '') {
  $script:results += [pscustomobject]@{ Test = $name; Pass = [bool]$cond; Detail = $detail }
  if (-not $cond) { Write-Host "FAIL: $name $detail" } else { Write-Host "PASS: $name" }
}
function Parse($H, $ws, $text) {
  Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/ai/parse" -Method Post -Headers $H -ContentType 'application/json' `
    -Body (@{ text = $text } | ConvertTo-Json)
}
# PS 5.1 hands ISO dates back as strings; pwsh 7 deserializes them to DateTime.
# Normalize to a UTC ISO string so .StartsWith checks work on both.
function IsoUtc($v) {
  if ($v -is [datetime]) { return $v.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ') }
  return [string]$v
}
$stamp = Get-Random
$em = "p5-$stamp@example.com"
$reg = Invoke-RestMethod -Uri "$base/auth/register" -Method Post -ContentType 'application/json' `
  -Body (@{ email = $em; password = 'P5test@1234'; name = 'P5 User' } | ConvertTo-Json)
$H = @{ Authorization = "Bearer $($reg.accessToken)" }
$ws = (Invoke-RestMethod -Uri "$base/workspaces" -Headers $H)[0]

# --- Parser: amounts, direction, dates, needs ---
$p = Parse $H $ws 'spent 250 on groceries yesterday'
Check 'expense: kind + exact 25000p' ($p.kind -eq 'EXPENSE' -and $p.amountPaise -eq '25000') "kind=$($p.kind) amt=$($p.amountPaise)"
$yest = (Get-Date).ToUniversalTime().AddDays(-1).ToString('yyyy-MM-dd')
Check 'yesterday date parsed' ((IsoUtc $p.occurredAt).StartsWith($yest)) "at=$($p.occurredAt)"
Check 'groceries matched a category' ($null -ne $p.categoryId) "cat=$($p.categoryName)"

$p = Parse $H $ws 'received salary of 85000'
Check 'income keyword -> INCOME, 8500000p' ($p.kind -eq 'INCOME' -and $p.amountPaise -eq '8500000') "kind=$($p.kind) amt=$($p.amountPaise)"

$p = Parse $H $ws 'paid Rs. 1,250.75 for electricity bill on 15/12'
Check 'comma amount + dd/mm date' ($p.amountPaise -eq '125075' -and (IsoUtc $p.occurredAt).StartsWith('2026-12-15')) "amt=$($p.amountPaise) at=$($p.occurredAt)"

$p = Parse $H $ws 'transfer 5000 to savings'
Check 'transfer detected + needs accounts' ($p.kind -eq 'TRANSFER' -and $p.needs.accounts -eq $true) "kind=$($p.kind)"

$p = Parse $H $ws 'bought coffee'
Check 'no amount -> needs.amount, still proposes' ($null -eq $p.amountPaise -and $p.needs.amount -eq $true) "amt=$($p.amountPaise)"

# Date-word digits must not become amounts
$p = Parse $H $ws 'paid bill 3 days ago'
Check '"3 days ago" not parsed as amount 3' (-not ($p.amountPaise -eq '300')) "amt=$($p.amountPaise)"
Check '3-days-ago date applied' ((IsoUtc $p.occurredAt).StartsWith((Get-Date).ToUniversalTime().AddDays(-3).ToString('yyyy-MM-dd')))

# Parse is read-only: transaction count unchanged after all parses above
$tx = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/transactions" -Headers $H
Check 'parse never writes (0 transactions)' ($tx.total -eq 0) "total=$($tx.total)"

# --- Receipt stub: 501 with guidance ---
$code = 0
try {
  $null = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/ai/receipt" -Method Post -Headers $H -ContentType 'application/json' `
    -Body (@{ imageBase64 = 'AAAA' } | ConvertTo-Json)
} catch { $code = $_.Exception.Response.StatusCode.value__ }
Check 'receipt without OCR_PROVIDER -> 501' ($code -eq 501) "code=$code"

# --- Credit card accounts ---
$bad = $false
try {
  $null = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/accounts" -Method Post -Headers $H -ContentType 'application/json' `
    -Body (@{ name = 'Bad CC'; type = 'CREDIT_CARD'; creditLimit = '100000'; billDay = 33 } | ConvertTo-Json)
} catch { $bad = $_.Exception.Response.StatusCode.value__ -eq 400 }
Check 'billDay=33 rejected 400' $bad

$cc = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/accounts" -Method Post -Headers $H -ContentType 'application/json' `
  -Body (@{ name = 'iCert'; bankName = 'ICICI'; type = 'CREDIT_CARD'; creditLimit = '100000'; billDay = 5; dueDay = 20 } | ConvertTo-Json)
Check 'credit card created with limit' ($cc.creditLimit -eq '10000000') "limit=$($cc.creditLimit)"

# Spend 30000 on the card -> balance -3000000p, owed 3000000p, util 30%
$null = Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/transactions" -Method Post -Headers $H -ContentType 'application/json' `
  -Body (@{ kind = 'EXPENSE'; title = 'Phone'; amount = '30000'; accountId = $cc.id } | ConvertTo-Json)
$acct = (Invoke-RestMethod -Uri "$base/workspaces/$($ws.id)/accounts" -Headers $H) | Where-Object { $_.id -eq $cc.id }
Check 'card balance negative exact' ($acct.currentBalance -eq '-3000000') "bal=$($acct.currentBalance)"
Check 'owed 3000000p, util 30%' ($acct.credit.owedPaise -eq '3000000' -and $acct.credit.utilizationPct -eq 30) "owed=$($acct.credit.owedPaise) util=$($acct.credit.utilizationPct)"
Check 'cycle spend equals owed (same cycle)' ($acct.credit.cycleSpendPaise -eq '3000000') "cycle=$($acct.credit.cycleSpendPaise)"
Check 'min due 5% rounded up = 150000p' ($acct.credit.minDuePaise -eq '150000') "min=$($acct.credit.minDuePaise)"
Check 'next due date present' ((IsoUtc $acct.credit.nextDueAt) -match '^\d{4}-\d{2}-20T') "due=$($acct.credit.nextDueAt)"

Write-Host "`n=== PHASE 5 SMOKE RESULTS ==="
$results | Format-Table -AutoSize
$failed = @($results | Where-Object { -not $_.Pass }).Count
Write-Host ("TOTAL: {0}  FAILED: {1}" -f $results.Count, $failed)
