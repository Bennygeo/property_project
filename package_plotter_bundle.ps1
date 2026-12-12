# Load .NET Compression
Add-Type -AssemblyName "System.IO.Compression.FileSystem"

$baseDir = "c:\Users\Benny\Desktop\the property project"
$bundlesDir = "$baseDir\bundles"
$stageDir = "$bundlesDir\_staging_plotter"
$bundlesZip = "$bundlesDir\plotter.zip"

Write-Host "=========================================" -ForegroundColor Cyan
Write-Host "   PACKAGING SITE EXPLORER FOR /plotter/ " -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan

# 1. Run production Angular build with base-href /plotter/
Write-Host "`n[Step 1/4] Building Angular app with base-href /plotter/..." -ForegroundColor Yellow
Set-Location $baseDir
npx ng build --configuration production --base-href /plotter/

if ($LASTEXITCODE -ne 0) {
    Write-Error "Angular build failed!"
    exit 1
}

# 2. Prepare staging directory
Write-Host "`n[Step 2/4] Preparing staging directory at $stageDir..." -ForegroundColor Yellow
if (Test-Path $stageDir) { Remove-Item -Recurse -Force $stageDir }
New-Item -ItemType Directory -Path $stageDir -Force | Out-Null

# 3. Copy frontend distribution files, backend plotter API, and write .htaccess + guide
Write-Host "`n[Step 3/4] Copying compiled frontend, backend plotter API, .htaccess, and assets..." -ForegroundColor Yellow
Copy-Item -Recurse -Force "$baseDir\dist\property-registry\browser\*" "$stageDir\"
New-Item -ItemType Directory -Path "$stageDir\backend\api\plotter" -Force | Out-Null
New-Item -ItemType Directory -Path "$stageDir\backend\config" -Force | Out-Null
New-Item -ItemType Directory -Path "$stageDir\backend\sql" -Force | Out-Null
Copy-Item -Recurse -Force "$baseDir\backend\api\plotter\*" "$stageDir\backend\api\plotter\"
Copy-Item -Recurse -Force "$baseDir\backend\config\*" "$stageDir\backend\config\"
Copy-Item -Force "$baseDir\backend\sql\plot_bookings_schema.sql" "$stageDir\backend\sql\"

$htaccessContent = @"
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /plotter/

  # If an existing asset or directory is requested, serve directly
  RewriteCond %{REQUEST_FILENAME} -f [OR]
  RewriteCond %{REQUEST_FILENAME} -d
  RewriteRule ^ - [L]

  # All other routes go to index.html for Angular SPA client routing
  RewriteRule ^ index.html [L]
</IfModule>

<IfModule mod_headers.c>
  # Cache control for static assets
  <FilesMatch "\.(js|css|svg|png|jpg|jpeg|gif|ico|webp|woff|woff2|ttf|eot)$">
    Header set Cache-Control "max-age=31536000, public, immutable"
  </FilesMatch>

  # No-cache for index.html
  <FilesMatch "\.html$">
    Header set Cache-Control "no-cache, no-store, must-revalidate"
    Header set Pragma "no-cache"
  </FilesMatch>
</IfModule>
"@
$utf8NoBom = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText("$stageDir\.htaccess", ($htaccessContent -replace "`r`n", "`n"), $utf8NoBom)

$readmeContent = @"
# Aranya Meadows - /plotter/ Deployment Guide
=====================================================
Target URL: http://onenewstory.in/plotter
Generated on: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')

## Target Configuration
- Base Href: `<base href="/plotter/">`
- Apache RewriteBase: `RewriteBase /plotter/`
- Pure static deployment (no PHP backend or database required)

## How to deploy to http://onenewstory.in/plotter:
1. In your cPanel / File Manager / FTP root (`public_html/`), create or open the `plotter` folder.
2. Upload and extract `plotter.zip` directly into `public_html/plotter/`.
   - Verified layout inside `public_html/plotter/`:
     `index.html`
     `.htaccess`
     `main-*.js` & lazy chunks
     `site-explorer/gallery/*.jpg`
3. Visit `http://onenewstory.in/plotter` in your browser.
4. Optional Google Maps 3D Overlay:
   - Click **Satellite Preview · Connect Google Maps** (top-left) or the **Settings** gear (top-right) and enter your Google Maps JavaScript API Key + Vector Map ID (`DEMO_MAP_ID` for testing).
"@
[System.IO.File]::WriteAllText("$stageDir\PLOTTER_DEPLOYMENT_GUIDE.md", ($readmeContent -replace "`r`n", "`n"), $utf8NoBom)

# 4. Create ZIP archive
Write-Host "`n[Step 4/4] Creating ZIP package at $bundlesZip..." -ForegroundColor Yellow
if (!(Test-Path $bundlesDir)) { New-Item -ItemType Directory -Path $bundlesDir -Force | Out-Null }
if (Test-Path $bundlesZip) { Remove-Item -Force $bundlesZip }
[System.IO.Compression.ZipFile]::CreateFromDirectory($stageDir, $bundlesZip, [System.IO.Compression.CompressionLevel]::Optimal, $false)

# Clean up staging directory
Remove-Item -Recurse -Force $stageDir

Write-Host "`nPackaging completed successfully!" -ForegroundColor Green
Get-Item $bundlesZip | Select-Object Name, FullName, @{Name="Size (MB)";Expression={[math]::Round($_.Length/1MB,2)}}, LastWriteTime | Format-Table -AutoSize
