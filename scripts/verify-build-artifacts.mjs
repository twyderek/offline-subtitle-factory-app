#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  collectReleaseArtifacts,
  createChecksumManifest,
  getExpectedArtifacts,
  verifyUpdaterMetadata,
} from '../lib/release-pipeline.mjs';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const options = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const match = /^--([^=]+)=(.*)$/.exec(arg);
  if (!match) throw new Error(`Expected --name=value argument, received ${arg}`);
  return [match[1], match[2]];
}));
const platform = options.platform || '';
const packageJson = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'));
const version = options.version || packageJson.version;
const distDirectory = path.resolve(options.dist || 'dist');
const checkSummariesPath = options.checksums ? path.resolve(options.checksums) : null;
const reportPath = options.report ? path.resolve(options.report) : null;

function run(command, args, { cwd, maxBuffer = 1024 * 1024 } = {}) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', windowsHide: true, maxBuffer });
  if (result.error || result.status !== 0) {
    const details = result.error?.code || String(result.stderr || result.stdout || '').trim().slice(0, 1200);
    throw new Error(`${path.basename(command)} ${args[0] || ''} failed${details ? `: ${details}` : ''}`);
  }
  return `${result.stdout || ''}\n${result.stderr || ''}`;
}

function verifyPe(filePath, launcher = false) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const dosHeader = Buffer.alloc(64);
    if (fs.readSync(fd, dosHeader, 0, dosHeader.length, 0) !== dosHeader.length || dosHeader.toString('ascii', 0, 2) !== 'MZ') {
      throw new Error(`${path.basename(filePath)} is not a Windows PE executable.`);
    }
    const peOffset = dosHeader.readUInt32LE(0x3c);
    const peHeader = Buffer.alloc(6);
    if (fs.readSync(fd, peHeader, 0, peHeader.length, peOffset) !== peHeader.length
      || peHeader.toString('ascii', 0, 4) !== 'PE\0\0'
      || !(launcher ? [0x14c, 0x8664] : [0x8664]).includes(peHeader.readUInt16LE(4))) {
      throw new Error(`${path.basename(filePath)} has an unexpected PE machine type.`);
    }
  } finally {
    fs.closeSync(fd);
  }
}

function readPlistString(plistPath, key) {
  return run('/usr/libexec/PlistBuddy', ['-c', `Print :${key}`, plistPath]).trim();
}

function directAppBundle(directory) {
  const apps = fs.readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.endsWith('.app'))
    .map((entry) => path.join(directory, entry.name));
  if (apps.length !== 1) throw new Error(`Expected one top-level .app in ${directory}; found ${apps.length}.`);
  return apps[0];
}

function verifyMacBundle(appPath, expectedVersion) {
  const plistPath = path.join(appPath, 'Contents', 'Info.plist');
  const version = readPlistString(plistPath, 'CFBundleShortVersionString');
  const executableName = readPlistString(plistPath, 'CFBundleExecutable');
  if (version !== expectedVersion) throw new Error(`Packaged app version mismatch: expected ${expectedVersion}, got ${version}.`);
  if (!executableName || path.basename(executableName) !== executableName) throw new Error('Packaged app executable metadata is invalid.');
  const executablePath = path.join(appPath, 'Contents', 'MacOS', executableName);
  const executableStat = fs.lstatSync(executablePath);
  if (!executableStat.isFile() || executableStat.isSymbolicLink()) throw new Error('Packaged app executable is missing or not a regular file.');

  run('/usr/bin/codesign', ['--verify', '--deep', '--strict', appPath], { maxBuffer: 4 * 1024 * 1024 });
  const identity = run('/usr/bin/codesign', ['-dv', '--verbose=4', appPath], { maxBuffer: 4 * 1024 * 1024 });
  if (!/Signature=adhoc/i.test(identity) && !/\bflags=[^\s]*adhoc/i.test(identity)) {
    throw new Error('Packaged macOS signature does not match the declared ad-hoc release policy.');
  }
  const teamMatch = /^TeamIdentifier=(.+)$/m.exec(identity);
  if (teamMatch && teamMatch[1].trim() !== 'not set') throw new Error('Packaged macOS app unexpectedly has a Team ID; update the release signing policy before publishing.');
  const architectures = run('/usr/bin/lipo', ['-archs', executablePath]).trim().split(/\s+/);
  if (!architectures.includes('arm64')) throw new Error('Packaged macOS executable does not contain arm64 code.');
  return {
    version,
    executableSha256: crypto.createHash('sha256').update(fs.readFileSync(executablePath)).digest('hex'),
    architectures,
    signature: 'ad-hoc',
    teamIdentifier: teamMatch?.[1].trim() || 'not set',
    gatekeeper: 'not assessed by this validator; current ad-hoc builds may be rejected',
  };
}

function verifyMacPackages(collection) {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') throw new Error('macOS arm64 runner is required to verify macOS release packages.');
  const macConfig = packageJson.build?.mac;
  if (macConfig?.identity !== null || macConfig?.hardenedRuntime !== false || macConfig?.gatekeeperAssess !== false) {
    throw new Error('macOS package signing configuration changed; update the expected signing policy and verifier together.');
  }
  const dmg = collection.required.find((name) => name.endsWith('.dmg'));
  const zip = collection.required.find((name) => name.endsWith('.zip'));
  const dmgPath = path.join(collection.root, dmg);
  const zipPath = path.join(collection.root, zip);
  run('/usr/bin/hdiutil', ['verify', dmgPath], { maxBuffer: 4 * 1024 * 1024 });
  run('/usr/bin/unzip', ['-tqq', zipPath], { maxBuffer: 4 * 1024 * 1024 });

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'osf-macos-artifact-check-'));
  const zipRoot = path.join(tempRoot, 'zip');
  const mountRoot = path.join(tempRoot, 'dmg');
  fs.mkdirSync(zipRoot);
  fs.mkdirSync(mountRoot);
  let mounted = false;
  try {
    run('/usr/bin/unzip', ['-q', zipPath, '-d', zipRoot], { maxBuffer: 4 * 1024 * 1024 });
    run('/usr/bin/hdiutil', ['attach', '-readonly', '-nobrowse', '-quiet', '-mountpoint', mountRoot, dmgPath], { maxBuffer: 4 * 1024 * 1024 });
    mounted = true;
    const zipBundle = verifyMacBundle(directAppBundle(zipRoot), version);
    const dmgBundle = verifyMacBundle(directAppBundle(mountRoot), version);
    if (zipBundle.executableSha256 !== dmgBundle.executableSha256) throw new Error('DMG and ZIP contain different app executables.');
    return { dmg: path.basename(dmgPath), zip: path.basename(zipPath), zipBundle, dmgBundle, containerChecks: ['hdiutil verify', 'unzip -tqq'] };
  } finally {
    let detachFailure = false;
    if (mounted) {
      const detach = spawnSync('/usr/bin/hdiutil', ['detach', mountRoot, '-quiet'], { encoding: 'utf8', windowsHide: true });
      detachFailure = Boolean(detach.error || detach.status !== 0);
    }
    fs.rmSync(tempRoot, { recursive: true, force: true });
    if (detachFailure) throw new Error('Could not detach the read-only DMG verification mount.');
  }
}

function verifyWindowsPackages(collection) {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Windows x64 runner is required to verify Windows release packages.');
  const packagePaths = collection.required.map((name) => path.join(collection.root, name));

  const powershell = path.join(appDir, 'scripts', 'assert-windows-unsigned-package.ps1');
  const appName = `${packageJson.build.productName}.exe`;
  const unpacked = path.join(collection.root, 'win-unpacked', appName);
  verifyPe(unpacked);
  const hash = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const executableSha256 = hash(unpacked);
  for (const file of packagePaths) {
    // NSIS may use an x86 bootstrapper even for an x64-only application.
    verifyPe(file, true);
    run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', powershell, '-Path', file]);
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'osf-nsis-'));
    try {
      run('7z.exe', ['e', '-y', '-r', file, 'app-64.7z', '-o' + temp]);
      const archive = path.join(temp, 'app-64.7z');
      run('7z.exe', ['t', archive]);
      run('7z.exe', ['e', '-y', archive, appName, '-o' + temp]);
      const embedded = path.join(temp, appName);
      verifyPe(embedded);
      if (hash(embedded) !== executableSha256) throw new Error('Embedded application mismatch: ' + path.basename(file));
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  }
  return { executableSha256, packages: packagePaths.map((filePath) => path.basename(filePath)), architecture: 'x64', signature: 'unsigned (Authenticode NotSigned)' };
}

try {
  if (!['darwin-arm64', 'win32-x64'].includes(platform)) throw new Error('Use --platform=darwin-arm64 or --platform=win32-x64.');
  if (version !== packageJson.version) throw new Error(`Verifier version ${version} does not match package version ${packageJson.version}.`);
  const collection = collectReleaseArtifacts({ platform, version, directory: distDirectory });
  verifyUpdaterMetadata(collection);
  const platformCheck = platform === 'darwin-arm64' ? verifyMacPackages(collection) : verifyWindowsPackages(collection);
  const checksumText = createChecksumManifest(collection.root, collection.artifacts);
  if (checkSummariesPath) {
    fs.mkdirSync(path.dirname(checkSummariesPath), { recursive: true });
    fs.writeFileSync(checkSummariesPath, checksumText, { flag: 'wx', mode: 0o644 });
  }
  const report = {
    status: 'pass',
    platform,
    version,
    artifacts: collection.artifacts,
    checksumsSha256: crypto.createHash('sha256').update(checksumText).digest('hex'),
    platformCheck,
    note: platform === 'darwin-arm64' ? 'Ad-hoc signing does not establish Developer ID notarization or Gatekeeper acceptance.' : 'Unsigned Windows packages require the published unsigned-status disclosure.',
  };
  if (reportPath) {
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  }
  console.log(`Artifact verification PASS: ${platform} v${version}; ${collection.artifacts.length} release asset(s).`);
} catch (error) {
  console.error(`[artifacts] ${error.message}`);
  process.exitCode = 1;
}
