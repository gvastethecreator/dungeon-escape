[CmdletBinding()]
param(
  [string]$OutputDirectory = (Join-Path $PSScriptRoot "..\public\assets\audio\dungeon"),
  [switch]$EnemyOnly
)

$ErrorActionPreference = "Stop"
$options = @("--out", $OutputDirectory)
if ($EnemyOnly) { $options += @("--prefix", "enemy-") }
python -B (Join-Path $PSScriptRoot "generate-effects.py") @options
if ($LASTEXITCODE -ne 0) { throw "Audio render failed ($LASTEXITCODE)" }
