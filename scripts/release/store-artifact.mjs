// @ts-check
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Compare Partner Center submission contents with the signed package used in a Store trial.
 * Scope: Windows ZIP64 inspection, SHA-256 block and payload validation, and a read-only installed receipt.
 * Does NOT belong: Signing, installing packages, importing certificates or connecting to Partner Center.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { repoRoot } from '../lib/paths.mjs';

const msixContentFields = [
  'blockCoverageSha256',
  'payloadSha256',
  'manifestSha256',
  'contentTypesSha256',
];
const WINDOWS_POWERSHELL = String.raw`C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe`;

/** @param {Record<string,unknown>} original @param {Record<string,unknown>} other */
export function matchingMsixContents(original, other) {
  return msixContentFields.every((key) => {
    const value = original[key];
    return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) && value === other[key];
  });
}

// Use the Windows ZIP64 reader. File names in the OPC ZIP are URI-encoded, while the block map
// stores decoded Windows paths. Decode ZIP names once and reject collisions before comparing.
const inspectPackage = String.raw`
$ErrorActionPreference = 'Stop'
$WarningPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.IO.Compression.FileSystem
function Hex($bytes) { [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant() }
function Digest($value) { Hex ($blockHasher.ComputeHash($value)) }
function DigestFile([string]$file) {
  $stream = [IO.File]::OpenRead($file)
  try { return Digest $stream } finally { $stream.Dispose() }
}
function ReadBlock([IO.Stream]$part, [byte[]]$buffer, [int]$size) {
  $offset = 0
  while ($offset -lt $size) {
    $read = $part.Read($buffer, $offset, $size - $offset)
    if ($read -eq 0) { throw 'Package part ended before its reported size.' }
    $offset += $read
  }
}
$package = $env:TTSNATIVE_INSPECT_MSIX
$expectedName = $env:TTSNATIVE_INSPECT_STORE_NAME
$archive = [IO.Compression.ZipFile]::OpenRead($package)
try {
  $parts = [Collections.Generic.Dictionary[string, IO.Compression.ZipArchiveEntry]]::new([StringComparer]::OrdinalIgnoreCase)
  foreach ($entry in $archive.Entries) {
    $name = [uri]::UnescapeDataString($entry.FullName)
    if ($name -match '[<>:"\\|?*\x00-\x1f]|^/|[ .](?:/|$)|//|/$') { throw "Invalid package part: $name" }
    $parts.Add($name, $entry)
  }
  $footprints = @('AppxBlockMap.xml', '[Content_Types].xml', 'AppxSignature.p7x', 'AppxMetadata/CodeIntegrity.cat')
  $metadata = @{}
  foreach ($name in @('AppxBlockMap.xml', 'AppxManifest.xml', '[Content_Types].xml')) {
    if (!$parts.ContainsKey($name)) { throw "Missing package part: $name" }
    $stream = $parts[$name].Open()
    try {
      $xml = [xml]::new()
      $xml.XmlResolver = $null
      $xml.PreserveWhitespace = $true
      $xml.Load($stream)
      $metadata[$name] = $xml
    } finally { $stream.Dispose() }
  }
  $map = $metadata['AppxBlockMap.xml'].DocumentElement
  if ($map.LocalName -cne 'BlockMap' -or $map.NamespaceURI -cne 'http://schemas.microsoft.com/appx/2010/blockmap' -or $map.HashMethod -cne 'http://www.w3.org/2001/04/xmlenc#sha256') { throw 'The MSIX block map must use SHA-256.' }
  $names = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
  $payload = [Collections.Generic.SortedDictionary[string,string]]::new([StringComparer]::Ordinal)
  $coverage = [Collections.Generic.SortedDictionary[string,string]]::new([StringComparer]::Ordinal)
  $buffer = [byte[]]::new(65536)
  $blockHasher = [Security.Cryptography.SHA256]::Create()
  foreach ($file in $map.SelectNodes('*[local-name()="File"]')) {
    $name = $file.GetAttribute('Name').Replace('\', '/')
    if (!$names.Add($name) -or !$parts.ContainsKey($name) -or $parts[$name].Length -ne [long]$file.Size) { throw "Invalid, repeated or missing block map part: $name" }
    $part = $parts[$name].Open()
    $hasher = [Security.Cryptography.IncrementalHash]::CreateHash([Security.Cryptography.HashAlgorithmName]::SHA256)
    try {
      $left = $parts[$name].Length
      $blocks = [Collections.Generic.List[string]]::new()
      foreach ($block in $file.SelectNodes('*[local-name()="Block"]')) {
        if ($left -eq 0 -and ($blocks.Count -gt 0 -or $file.Size -ne '0')) { throw "Extra block in $name" }
        $size = [int][Math]::Min($left, $buffer.Length)
        ReadBlock $part $buffer $size
        if ([Convert]::ToBase64String($blockHasher.ComputeHash($buffer, 0, $size)) -cne $block.Hash) { throw "Block digest mismatch in $name" }
        $hasher.AppendData($buffer, 0, $size)
        $left -= $size
        $blocks.Add($block.Hash)
      }
      if ($left -ne 0) { throw "Incomplete block coverage for $name" }
      if ($name -notin $footprints) {
        $payload.Add($name, (Hex ($hasher.GetHashAndReset())))
        $coverage.Add($name, $file.Size + '|' + ($blocks -join ','))
      }
    } finally { $hasher.Dispose(); $part.Dispose() }
  }
  foreach ($name in $parts.Keys) {
    if ($name -notin $footprints -and !$names.Contains($name)) { throw "Part missing from block map: $name" }
  }
  if (!$payload.ContainsKey('TTSNative.exe') -or !$payload.ContainsKey('AppxManifest.xml')) { throw 'Executable or app manifest missing from block map.' }
  $manifest = $metadata['AppxManifest.xml']
  $identity = $manifest.SelectSingleNode('/*[local-name()="Package"]/*[local-name()="Identity"]')
  if ($identity.Name -cne $expectedName -or $identity.Publisher -cne $env:TTSNATIVE_INSPECT_STORE_PUBLISHER -or $identity.ProcessorArchitecture -cne 'x64') { throw 'MSIX does not have the x64 Partner Center identity.' }
  # Signing can add content types for its signature footprints. Compare the other XML entries.
  $types = [Collections.Generic.SortedSet[string]]::new([StringComparer]::Ordinal)
  $allTypes = $metadata['[Content_Types].xml'].DocumentElement
  if ($allTypes.LocalName -cne 'Types' -or $allTypes.NamespaceURI -cne 'http://schemas.openxmlformats.org/package/2006/content-types') { throw 'Invalid package content types.' }
  $extensions = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
  foreach ($name in $payload.Keys) { $null = $extensions.Add([IO.Path]::GetExtension($name)) }
  foreach ($type in $allTypes.ChildNodes) {
    if ($type.NodeType -ne 'Element') { continue }
    $isSignatureType = $type.PartName -in @('/AppxSignature.p7x', '/AppxMetadata/CodeIntegrity.cat') -or ($type.Extension -in @('p7x', 'cat') -and !$extensions.Contains('.' + $type.Extension))
    if (!$isSignatureType) { $null = $types.Add($type.OuterXml) }
  }
  function InventoryHash($entries) {
    $rows = @($entries.GetEnumerator() | ForEach-Object { $_.Key + '|' + $_.Value })
    return Digest ([Text.Encoding]::UTF8.GetBytes(($rows -join "\n")))
  }
  function InstalledPartHash([string]$root, [string]$name) {
    $file = [IO.Path]::GetFullPath([IO.Path]::Combine($root, $name))
    if (!$file.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) { throw "Installed part is outside the package: $name" }
    try { return DigestFile $file }
    catch { throw "Cannot read installed package part: $name" }
  }
  function MatchInstalledParts([string]$root, $expected) {
    $observed = [Collections.Generic.SortedDictionary[string,string]]::new([StringComparer]::Ordinal)
    foreach ($entry in $expected.GetEnumerator()) {
      $hash = InstalledPartHash $root $entry.Key
      if ($hash -cne $entry.Value) { throw "Installed package part does not match signed archive: $($entry.Key)" }
      $observed.Add($entry.Key, $hash)
    }
    return ,$observed
  }
  $signingParts = [Collections.Generic.SortedDictionary[string,string]]::new([StringComparer]::Ordinal)
  foreach ($name in @('AppxSignature.p7x', 'AppxMetadata/CodeIntegrity.cat')) {
    if (!$parts.ContainsKey($name)) { continue }
    $stream = $parts[$name].Open()
    try { $signingParts.Add($name, (Digest $stream)) } finally { $stream.Dispose() }
  }
  $blockMap = $parts['AppxBlockMap.xml'].Open()
  try { $blockMapHash = Digest $blockMap } finally { $blockMap.Dispose() }
  $installed = $null
  $installedRoot = $env:TTSNATIVE_INSPECT_MSIX_DIRECTORY
  if ($env:TTSNATIVE_INSPECT_STORE_INSTALLED -eq '1') {
    Import-Module (Join-Path $PSHOME 'Modules\Appx\Appx.psd1')
    $installed = Appx\Get-AppxPackage -Name $expectedName -PackageTypeFilter Main | Where-Object { $_.Version.ToString() -ceq $identity.Version -and $_.SignatureKind.ToString() -ceq 'Store' }
    if (@($installed).Count -ne 1 -or !$installed.InstallLocation) { throw 'Install the matching Microsoft Store-signed candidate before verifying the trial.' }
    $installedRoot = $installed.InstallLocation
  }
  $installedContents = $null
  if ($installedRoot) {
    if (!$signingParts.ContainsKey('AppxSignature.p7x')) { throw 'The archive has no AppxSignature.p7x to compare with the installed package.' }
    $prefix = [IO.Path]::GetFullPath($installedRoot).TrimEnd([char[]]@('\', '/')) + [IO.Path]::DirectorySeparatorChar
    $installedMap = InstalledPartHash $prefix 'AppxBlockMap.xml'
    if ($installedMap -cne $blockMapHash) { throw 'Installed package part does not match signed archive: AppxBlockMap.xml' }
    $installedPayload = MatchInstalledParts $prefix $payload
    $installedSignature = MatchInstalledParts $prefix $signingParts
    $installedContents = [pscustomobject]@{
      manifestSha256 = $installedPayload['AppxManifest.xml']
      blockMapSha256 = $installedMap
      payloadSha256 = (InventoryHash $installedPayload)
      signatureFootprintSha256 = (InventoryHash $installedSignature)
    }
  }
  $runtime = $null
  if ($env:TTSNATIVE_INSPECT_RUNTIME_FILES -eq '1') {
    $runtime = [ordered]@{}
    foreach ($entry in $payload.GetEnumerator()) {
      if ($entry.Key.StartsWith('runtime/', [StringComparison]::Ordinal)) {
        $runtime.Add($entry.Key.Substring(8), $entry.Value)
      }
    }
  }
  $receipt = [ordered]@{
    sha256 = (DigestFile $package)
    blockMapSha256 = $blockMapHash
    blockCoverageSha256 = (InventoryHash $coverage)
    payloadSha256 = (InventoryHash $payload)
    manifestSha256 = $payload['AppxManifest.xml']
    contentTypesSha256 = (Digest ([Text.Encoding]::UTF8.GetBytes(($types -join "\n"))))
    packageName = $expectedName
    version = $identity.Version
    signatureFootprintSha256 = if ($signingParts.ContainsKey('AppxSignature.p7x')) { InventoryHash $signingParts } else { $null }
    installedFullName = $installed.PackageFullName
    signatureKind = if ($installed) { $installed.SignatureKind.ToString() } else { $null }
    installedContents = $installedContents
  }
  if ($null -ne $runtime) { $receipt.Add('runtimeFiles', $runtime) }
  [pscustomobject]$receipt | ConvertTo-Json -Compress
} finally { $archive.Dispose(); if ($blockHasher) { $blockHasher.Dispose() } }
`;

/** @param {string} file @param {boolean} installed @param {string} [directory] @param {boolean} [runtimeFiles] */
function inspectPackageFile(file, installed, directory = '', runtimeFiles = false) {
  const identity = JSON.parse(
    readFileSync(path.join(repoRoot, 'apps/desktop/store/identity.json'), 'utf8'),
  );
  if (process.platform !== 'win32') throw new Error('MSIX verification requires Windows.');
  return JSON.parse(
    execFileSync(
      WINDOWS_POWERSHELL,
      ['-NoProfile', '-NonInteractive', '-Command', inspectPackage],
      {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        ...(runtimeFiles ? { maxBuffer: 16_777_216 } : {}),
        env: {
          ...process.env,
          TTSNATIVE_INSPECT_MSIX: path.resolve(file),
          TTSNATIVE_INSPECT_STORE_NAME: identity.name,
          TTSNATIVE_INSPECT_STORE_PUBLISHER: identity.publisher,
          TTSNATIVE_INSPECT_STORE_INSTALLED: installed ? '1' : '0',
          TTSNATIVE_INSPECT_MSIX_DIRECTORY: directory,
          TTSNATIVE_INSPECT_RUNTIME_FILES: runtimeFiles ? '1' : '0',
        },
        windowsHide: true,
      },
    ),
  );
}

/** @param {string} file @param {boolean} [installed] */
export function inspectMsix(file, installed = false) {
  return inspectPackageFile(file, installed);
}

/** @param {string} file @param {string} version @param {{runtimeFiles?:boolean}} [options] */
export function inspectStoreSubmission(file, version, options = {}) {
  const submission = inspectPackageFile(file, false, '', options.runtimeFiles);
  if (submission.version !== `${version}.0` || submission.signatureFootprintSha256 !== null)
    throw new Error('Expected the original unsigned MSIX for this version.');
  return submission;
}

/** Compare a directory without asserting installation or Store acquisition.
 * @param {string} file @param {string} directory
 */
export function compareMsixDirectory(file, directory) {
  return inspectPackageFile(file, false, path.resolve(directory));
}

/** @param {string} file */
function verifyStoreSignature(file) {
  const programs = process.env['ProgramFiles(x86)'] ?? String.raw`C:\Program Files (x86)`;
  const kits = path.join(programs, 'Windows Kits', '10', 'bin');
  const tool = (existsSync(kits) ? readdirSync(kits) : [])
    .filter((name) => /^10(\.\d+){3}$/.test(name))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
    .map((version) => path.join(kits, version, 'x64', 'signtool.exe'))
    .find((exe) => existsSync(exe));
  if (!tool) throw new Error('SignTool.exe from the Windows SDK is required.');
  execFileSync(tool, ['verify', '/pa', path.resolve(file)], { windowsHide: true });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [submission, signed] = process.argv.slice(2);
  if (!submission || !signed)
    throw new Error('Pass the original submission and signed MSIX files.');
  verifyStoreSignature(signed);
  const upload = inspectMsix(submission);
  const qualification = inspectMsix(signed, true);
  if (!matchingMsixContents(upload, qualification)) {
    throw new Error('The submission and Store-signed package have different application contents.');
  }
  console.log(JSON.stringify({ method: 'windows-signtool', upload, qualification }, null, 2));
}
