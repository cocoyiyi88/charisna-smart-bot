[CmdletBinding()]
param([Parameter(Mandatory)][string]$Directory)

$ErrorActionPreference = 'Stop'
$folder = (Resolve-Path -LiteralPath $Directory).Path
$expected = @('Charisna-Smart-Bot-Setup.exe','Charisna-Smart-Bot-Portable.exe')
$hashes = @{}
foreach ($line in Get-Content -LiteralPath (Join-Path $folder 'SHA256SUMS.txt')) {
    if ($line -cnotmatch '^([0-9a-fA-F]{64})  (Charisna-Smart-Bot-(?:Setup|Portable)\.exe)$') {
        throw 'Format SHA256SUMS tidak valid.'
    }
    $name = $Matches[2]
    if ($hashes.ContainsKey($name)) { throw "Checksum ganda untuk $name." }
    $hashes[$name] = $Matches[1].ToLowerInvariant()
}
if ($hashes.Count -ne $expected.Count) { throw 'Manifest harus berisi checksum kedua executable.' }
foreach ($name in $expected) {
    $stream = [IO.File]::OpenRead((Join-Path $folder $name))
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $actual = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '').ToLowerInvariant() }
    finally { $stream.Dispose(); $sha.Dispose() }
    if ($actual -cne $hashes[$name]) { throw "Checksum berbeda untuk $name." }
    [pscustomobject]@{ File=$name; SHA256=$actual; Verified=$true }
}
