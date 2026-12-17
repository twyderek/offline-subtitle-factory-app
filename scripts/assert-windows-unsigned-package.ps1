[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string[]]$Path
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

foreach ($PackagePath in $Path) {
  if (-not (Test-Path -LiteralPath $PackagePath -PathType Leaf)) {
    throw "Package file is missing: $PackagePath"
  }
  $signature = Get-AuthenticodeSignature -LiteralPath $PackagePath
  if ($signature.Status.ToString() -ne 'NotSigned') {
    throw "Expected an unsigned Windows package; $([System.IO.Path]::GetFileName($PackagePath)) status is $($signature.Status)."
  }
  Write-Output "$([System.IO.Path]::GetFileName($PackagePath)): NotSigned (expected by current release policy)"
}
