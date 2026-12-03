# search_repo.ps1 - Search codebase with best available tool
#
# Usage: .\scripts\search_repo.ps1 <pattern> [path] [options]
#
# Examples:
#   .\scripts\search_repo.ps1 "TODO"
#   .\scripts\search_repo.ps1 "function.*login" -Path "src/"
#   .\scripts\search_repo.ps1 "error" -FileType "ts"

param(
    [Parameter(Mandatory = $true, Position = 0)]
    [string]$Pattern,
    
    [Parameter(Position = 1)]
    [string]$Path = ".",
    
    [Parameter()]
    [string]$FileType,
    
    [Parameter()]
    [switch]$CaseSensitive
)

# Try ripgrep first (fastest)
$rgAvailable = Get-Command rg -ErrorAction SilentlyContinue

if ($rgAvailable) {
    Write-Host "# Using ripgrep" -ForegroundColor Gray
    
    $rgArgs = @("--color=always")
    
    if ($FileType) {
        $rgArgs += "--type"
        $rgArgs += if ($FileType -eq "rs") { "rust" } else { $FileType }
    }
    
    if ($CaseSensitive) {
        $rgArgs += "--case-sensitive"
    } else {
        $rgArgs += "--ignore-case"
    }
    
    $rgArgs += @("-e", $Pattern, "--", $Path)
    & rg @rgArgs
    $rgExitCode = $LASTEXITCODE
    if ($rgExitCode -eq 1) {
        Write-Output "No matches found for: $Pattern"
        exit 0
    }
    exit $rgExitCode
}

# Fall back to Select-String
Write-Host "# Using Select-String (install ripgrep for better performance)" -ForegroundColor Gray

# Build file filter
if ($FileType) {
    $extensions = switch ($FileType.ToLowerInvariant()) {
        "ts" { @(".ts", ".tsx", ".cts", ".mts") }
        "js" { @(".js", ".jsx", ".cjs", ".mjs", ".vue") }
        "py" { @(".py", ".pyi") }
        "go" { @(".go") }
        "rs" { @(".rs") }
        "rust" { @(".rs") }
        "md" { @(".markdown", ".md", ".mdown", ".mdwn", ".mdx", ".mkd", ".mkdn") }
        "markdown" { @(".markdown", ".md", ".mdown", ".mdwn", ".mdx", ".mkd", ".mkdn") }
        default { @(".$($FileType.ToLowerInvariant())") }
    }
}

try {
    if (Test-Path -LiteralPath $Path -PathType Leaf) {
        $files = Get-Item -LiteralPath $Path -ErrorAction Stop
    } else {
        $files = Get-ChildItem -LiteralPath $Path -Recurse -File -ErrorAction Stop
    }

    $results = $files |
    Where-Object { 
        if ($FileType) { 
            $_.Extension.ToLowerInvariant() -in $extensions
        }
        else { 
            $true 
        } 
    } |
    Select-String -Pattern $Pattern -CaseSensitive:$CaseSensitive
    
    if ($results) {
        $results | ForEach-Object {
            $relativePath = $_.Path
            $lineNum = $_.LineNumber
            $line = $_.Line
            Write-Output "${relativePath}:${lineNum}:${line}"
        }
    }
    else {
        Write-Host "No matches found for: $Pattern"
    }
}
catch {
    Write-Host "Search error: $_" -ForegroundColor Red
    exit 1
}
