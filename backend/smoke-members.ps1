# Phase 2 smoke: invitations, role assignment, and server-side permission enforcement.
$ErrorActionPreference = 'Stop'
$base = 'http://localhost:3000/v1'
$results = @()
function Check($name, $cond, $detail = '') {
  $script:results += [pscustomobject]@{ Test = $name; Pass = [bool]$cond; Detail = $detail }
  if (-not $cond) { Write-Host "FAIL: $name $detail" } else { Write-Host "PASS: $name" }
}
$stamp = Get-Random
$memberEmail = "member-$stamp@example.com"

# Admin (seeded demo user)
$adminLogin = Invoke-RestMethod -Uri "$base/auth/login" -Method Post -ContentType 'application/json' `
  -Body (@{ email = 'demo@paisalog.app'; password = 'Demo@1234' } | ConvertTo-Json)
$AH = @{ Authorization = "Bearer $($adminLogin.accessToken)" }
$adminWs = (Invoke-RestMethod -Uri "$base/workspaces" -Headers $AH)[0]

# 1. Invite a (not-yet-registered) email
$inv = Invoke-RestMethod -Uri "$base/workspaces/$($adminWs.id)/members/invite" -Method Post -Headers $AH -ContentType 'application/json' `
  -Body (@{ email = $memberEmail } | ConvertTo-Json)
Check 'admin can invite by email' ($inv.token.Length -gt 10)

# 2. Invited user registers and sees the pending invitation
$memReg = Invoke-RestMethod -Uri "$base/auth/register" -Method Post -ContentType 'application/json' `
  -Body (@{ email = $memberEmail; password = 'Member@1234'; name = 'New Member' } | ConvertTo-Json)
$MH = @{ Authorization = "Bearer $($memReg.accessToken)" }
$mine = Invoke-RestMethod -Uri "$base/invitations/mine" -Headers $MH
Check 'invited user sees pending invite' (@($mine).Count -ge 1)

# 3. Accept -> joined workspace as ACTIVE Member
$null = Invoke-RestMethod -Uri "$base/invitations/accept" -Method Post -Headers $MH -ContentType 'application/json' `
  -Body (@{ token = $inv.token } | ConvertTo-Json)
$memWsList = Invoke-RestMethod -Uri "$base/workspaces" -Headers $MH
$joined = $memWsList | Where-Object { $_.id -eq $adminWs.id }
Check 'accept grants Member-role membership' ($joined.role.name -eq 'Member')

# 4. Member can view workspace accounts (per default Member permissions)
$null = Invoke-RestMethod -Uri "$base/workspaces/$($adminWs.id)/accounts" -Headers $MH
Check 'member can view accounts' $true

# 5. Member CANNOT invite (server-side RBAC, not just UI)
$denied = $false
try {
  $null = Invoke-RestMethod -Uri "$base/workspaces/$($adminWs.id)/members/invite" -Method Post -Headers $MH -ContentType 'application/json' `
    -Body (@{ email = "x-$stamp@example.com" } | ConvertTo-Json)
} catch { $denied = $_.Exception.Response.StatusCode.value__ -eq 403 }
Check 'member invite attempt rejected 403' $denied

# 6. Admin edits Member role permissions -> removes transfer -> member blocked
$roles = Invoke-RestMethod -Uri "$base/workspaces/$($adminWs.id)/roles" -Headers $AH
$memberRole = $roles | Where-Object { $_.name -eq 'Member' }
$perms = @($memberRole.permissions.permission | Where-Object { $_ -ne 'transactions:transfer' })
$null = Invoke-RestMethod -Uri "$base/workspaces/$($adminWs.id)/roles/$($memberRole.id)/permissions" -Method Patch -Headers $AH -ContentType 'application/json' `
  -Body (@{ permissions = $perms } | ConvertTo-Json)

# Member needs an account in the ADMIN workspace to attempt a transfer; admin creates a pair
$accA = Invoke-RestMethod -Uri "$base/workspaces/$($adminWs.id)/accounts" -Method Post -Headers $AH -ContentType 'application/json' `
  -Body (@{ name = "RBAC-A-$stamp"; openingBalance = '1000' } | ConvertTo-Json)
$accB = Invoke-RestMethod -Uri "$base/workspaces/$($adminWs.id)/accounts" -Method Post -Headers $AH -ContentType 'application/json' `
  -Body (@{ name = "RBAC-B-$stamp"; openingBalance = '0' } | ConvertTo-Json)
$blocked = $false
try {
  $null = Invoke-RestMethod -Uri "$base/workspaces/$($adminWs.id)/transfers" -Method Post -Headers $MH -ContentType 'application/json' `
    -Body (@{ fromAccountId = $accA.id; toAccountId = $accB.id; amount = '1' } | ConvertTo-Json)
} catch { $blocked = $_.Exception.Response.StatusCode.value__ -eq 403 }
Check 'permission removed -> member transfer blocked 403' $blocked

# Restore the permission -> transfer allowed again
$perms2 = $perms + 'transactions:transfer'
$null = Invoke-RestMethod -Uri "$base/workspaces/$($adminWs.id)/roles/$($memberRole.id)/permissions" -Method Patch -Headers $AH -ContentType 'application/json' `
  -Body (@{ permissions = $perms2 } | ConvertTo-Json)
$ok = $false
try {
  $null = Invoke-RestMethod -Uri "$base/workspaces/$($adminWs.id)/transfers" -Method Post -Headers $MH -ContentType 'application/json' `
    -Body (@{ fromAccountId = $accA.id; toAccountId = $accB.id; amount = '1'; idempotencyKey = "rbac-$stamp" } | ConvertTo-Json)
  $ok = $true
} catch { $ok = $false }
Check 'permission restored -> member transfer allowed' $ok

Write-Host "`n=== PHASE 2 SMOKE RESULTS ==="
$results | Format-Table -AutoSize
$failed = @($results | Where-Object { -not $_.Pass }).Count
Write-Host ("TOTAL: {0}  FAILED: {1}" -f $results.Count, $failed)
