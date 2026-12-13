# Installs Prompter for the current user.
#   irm https://raw.githubusercontent.com/Daozhu1007/Prompter/main/install.ps1 | iex
# Set PROMPTER_REF to a tag (for example v2.0.1) to pin a version.
$ErrorActionPreference = "Stop"

$repo = "Daozhu1007/Prompter"
$ref = if ($env:PROMPTER_REF) { $env:PROMPTER_REF } else { "main" }
$target = Join-Path $env:LOCALAPPDATA "Prompter"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "Node.js 22.19 or newer is required: https://nodejs.org"
}
$nodeVersion = (& node -p "process.versions.node").Trim()
if ([version]$nodeVersion -lt [version]"22.19.0") {
    throw "Node.js 22.19 or newer is required (found $nodeVersion)."
}
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw "npm was not found next to node. Reinstall Node.js with npm included."
}

$staging = Join-Path ([IO.Path]::GetTempPath()) ("prompter-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $staging | Out-Null

try {
    $zip = Join-Path $staging "prompter.zip"
    $url = if ($ref -match '^[0-9]') {
        "https://codeload.github.com/$repo/zip/refs/tags/$ref"
    } else {
        "https://codeload.github.com/$repo/zip/refs/heads/$ref"
    }

    Write-Host "Downloading $url"
    Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing
    Expand-Archive -Path $zip -DestinationPath $staging -Force

    $src = Get-ChildItem -Path $staging -Directory | Select-Object -First 1
    if (-not $src) { throw "the archive did not contain a source directory" }

    Write-Host "Installing dependencies"
    Push-Location $src.FullName
    try {
        & npm install --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw "npm install failed with exit code $LASTEXITCODE" }

        # npm runs "prepare" for the local package, which compiles tui/dist.
        if (-not (Test-Path (Join-Path $src.FullName "tui\dist\cli.js"))) {
            & npm run build
            if ($LASTEXITCODE -ne 0) { throw "build failed with exit code $LASTEXITCODE" }
        }

        & npm prune --omit=dev --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw "npm prune failed with exit code $LASTEXITCODE" }
    } finally {
        Pop-Location
    }

    if (Test-Path $target) { Remove-Item -Recurse -Force $target }
    New-Item -ItemType Directory -Path (Split-Path $target -Parent) -Force | Out-Null
    Move-Item -Path $src.FullName -Destination $target

    $bin = Join-Path $target "bin"
    $shim = Join-Path $bin "prompter.cmd"
    @"
@echo off
node "%~dp0prompter.mjs" %*
"@ | Set-Content -Path $shim -Encoding ascii

    $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
    $parts = @($userPath -split ';' | Where-Object { $_ -and $_.Trim() })
    if ($env:PROMPTER_NO_PATH) {
        Write-Host "Skipping PATH update (PROMPTER_NO_PATH is set)"
    } elseif (-not ($parts | Where-Object { $_.TrimEnd('\') -ieq $bin.TrimEnd('\') })) {
        $newPath = (@($parts) + $bin) -join ';'
        [Environment]::SetEnvironmentVariable("Path", $newPath, "User")
        $env:Path = "$env:Path;$bin"
    }

    Write-Host ""
    Write-Host "Prompter installed to $target"
    Write-Host "Open a new terminal, then run: prompter"
} finally {
    if (Test-Path $staging) { Remove-Item -Recurse -Force $staging -ErrorAction SilentlyContinue }
}
