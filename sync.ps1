# Hack 9300 - one-click sync
# Saves your changes, downloads your teammate's changes, and uploads everything to GitHub.
# Run it by double-clicking sync.cmd, or in a terminal:  .\sync.cmd "what I changed"

param([string]$Message = "")

Set-Location -Path $PSScriptRoot

Write-Host ""
Write-Host "=== Hack 9300 sync ===" -ForegroundColor Cyan

# 1. Save (commit) your own changes, if there are any
git add -A
$changes = git status --porcelain
if ($changes) {
    if (-not $Message) { $Message = Read-Host "What did you change? (press Enter to skip)" }
    if (-not $Message) { $Message = "Update " + (Get-Date -Format "yyyy-MM-dd HH:mm") }
    git commit -m $Message | Out-Null
    Write-Host "Saved your changes: $Message" -ForegroundColor Green
} else {
    Write-Host "You have no new changes of your own."
}

# 2. Download your teammate's changes and put yours on top of them
git pull --rebase
if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "CONFLICT: you and your teammate changed the same lines of the same file." -ForegroundColor Red
    Write-Host "Ask Claude (or your AI tool): 'I have a git rebase conflict, please resolve it'." -ForegroundColor Yellow
    Write-Host "Nothing was uploaded. Your work is safe."
    exit 1
}

# 3. Upload everything to GitHub
git push
if ($LASTEXITCODE -ne 0) {
    Write-Host "Upload failed. Check your internet and run sync again." -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "Done! You now have the newest version, and your teammate can get yours." -ForegroundColor Green
git log --oneline -5
