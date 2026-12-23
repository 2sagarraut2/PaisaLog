# Generates PaisaLog app icon(s) with GDI+. Run from mobile/: scripts\make-icon.ps1
Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'Stop'
$outDir = Join-Path $PSScriptRoot '..\assets'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function New-PaisaIcon {
  param([int]$Size, [string]$OutFile, [switch]$Transparent, [double]$Pad = 0.0)

  $bmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.Clear([System.Drawing.Color]::Transparent)

  # background: squircle-ish rounded rect (Expo masks it per platform anyway)
  if (-not $Transparent) {
    $rect = New-Object System.Drawing.RectangleF(0, 0, $Size, $Size)
    $radius = $Size * 0.18
    $gp = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $radius * 2
    $gp.AddArc(0, 0, $d, $d, 180, 90)
    $gp.AddArc($Size - $d, 0, $d, $d, 270, 90)
    $gp.AddArc($Size - $d, $Size - $d, $d, $d, 0, 90)
    $gp.AddArc(0, $Size - $d, $d, $d, 90, 90)
    $gp.CloseFigure()
    $brush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 12, 12, 12))
    $g.FillPath($brush, $gp)
    # hairline ring for premium feel
    $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(70, 255, 255, 255), [Math]::Max(2, $Size * 0.006))
    $inset = [Math]::Max(2, $Size * 0.02)
    $g.DrawArc($pen, $inset, $inset, $Size - 2 * $inset, $Size - 2 * $inset, 180, 360)
    $pen.Dispose(); $brush.Dispose(); $gp.Dispose()
  }

  # glyph: white Rs. sign, optically centered
  $emPt = [int]($Size * (0.60 - 2 * $Pad))
  $font = New-Object System.Drawing.Font('Segoe UI', $emPt, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $fmt = New-Object System.Drawing.StringFormat([System.Drawing.StringFormatFlags]::NoFitBlackBox -bor [System.Drawing.StringFormatFlags]::DisplayFormatControl -bor [System.Drawing.StringFormatFlags]::NoFontFallback)
  $s = [string][char]0x20B9
  $bbox = $g.MeasureString($s, $font, (New-Object System.Drawing.PointF([float]$Size, [float]$Size)), $fmt)
  # MeasureString adds padded box space; compensate around center
  $x = [float](($Size - $bbox.Width) / 2.0 + $Size * 0.02)
  $y = [float](($Size - $bbox.Height) / 2.0 + $Size * 0.03)
  $wb = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
  $g.DrawString($s, $font, $wb, (New-Object System.Drawing.PointF($x, $y)), $fmt)
  $wb.Dispose(); $font.Dispose(); $fmt.Dispose()

  $g.Dispose()
  $bmp.Save($OutFile, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  Write-Host "wrote $OutFile ($Size x $Size)"
}

$assets = (Resolve-Path $outDir).Path
New-PaisaIcon 1024 (Join-Path $assets 'icon.png')
New-PaisaIcon 1024 (Join-Path $assets 'splash-icon.png') -Transparent -Pad 0.10
New-PaisaIcon 1024 (Join-Path $assets 'adaptive-foreground.png') -Transparent -Pad 0.10
Write-Host 'done'
