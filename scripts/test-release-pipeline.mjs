import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  assembleReleaseAssets,
  collectReleaseArtifacts,
  createChecksumManifest,
  getExpectedArtifacts,
  validateReleaseIdentity,
  validateReleaseProvenance,
  validateReleaseSourceSha,
  verifyChecksumManifest,
  verifyUpdaterMetadata,
} from '../lib/release-pipeline.mjs';
import { runReleaseDraftChecker } from './check-release-draft.mjs';

const version = '0.52.0';
const tag = `v${version}`;
const sha = 'a'.repeat(40);
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'osf-release-pipeline-test-'));

function writeFixture(platform, directory, { includeOptional = false } = {}) {
  fs.mkdirSync(directory, { recursive: true });
  const expected = getExpectedArtifacts(platform, version);
  const artifacts = [...expected.required, ...(includeOptional ? expected.optional.slice(0, 1) : [])];
  for (const name of artifacts) fs.writeFileSync(path.join(directory, name), `fixture:${platform}:${name}`);
  fs.writeFileSync(path.join(directory, 'SHA256SUMS.txt'), createChecksumManifest(directory, artifacts));
  return artifacts;
}

try {
  const identity = validateReleaseIdentity({
    tag,
    ref: `refs/tags/${tag}`,
    packageVersion: version,
    headSha: sha,
    tagSha: sha,
  });
  assert.deepEqual(identity, { tag, version, sourceSha: sha });
  assert.throws(() => validateReleaseIdentity({ tag: `${tag};touch-pwned`, ref: `refs/tags/${tag}`, packageVersion: version, headSha: sha, tagSha: sha }), /stable vMAJOR/);
  assert.throws(() => validateReleaseIdentity({ tag, ref: 'refs/heads/main', packageVersion: version, headSha: sha, tagSha: sha }), /Workflow ref/);
  assert.throws(() => validateReleaseIdentity({ tag, ref: `refs/tags/${tag}`, packageVersion: '0.53.0', headSha: sha, tagSha: sha }), /does not match package version/);
  assert.throws(() => validateReleaseIdentity({ tag, ref: `refs/tags/${tag}`, packageVersion: version, headSha: sha, tagSha: 'b'.repeat(40) }), /does not match the release tag commit/);
  assert.equal(validateReleaseSourceSha({ tag, version, sourceSha: sha, resolvedTagSha: sha }), sha);
  assert.throws(() => validateReleaseSourceSha({ tag, version, sourceSha: sha, resolvedTagSha: 'b'.repeat(40) }), /no longer resolves/);
  console.log('PASS release source requires stable tag, exact selected ref, package version, and exact commit');

  const workflow = fs.readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8');
  assert.match(workflow, /^permissions:\n  contents: read$/m);
  assert.match(workflow, /ref: \$\{\{ github\.ref \}\}/);
  assert.match(workflow, /RELEASE_TAG: \$\{\{ inputs\.tag \}\}/);
  assert.match(workflow, /node scripts\/validate-release-source\.mjs/);
  assert.match(workflow, /scripts\/prepare-macos-runtime\.sh/);
  assert.match(workflow, /scripts\/prepare-windows-runtime\.ps1/);
  assert.match(workflow, /scripts\/verify-build-artifacts\.mjs/);
  assert.match(workflow, /scripts\/stage-platform-artifacts\.mjs/);
  assert.match(workflow, /name: release-macos-arm64\n\s+path: artifacts\/macos-arm64/);
  assert.match(workflow, /name: release-windows-x64\n\s+path: artifacts\/windows-x64/);
  assert.equal([...workflow.matchAll(/RELEASE_SOURCE_SHA: \$\{\{ needs\.validate-source\.outputs\.source_sha \}\}/g)].length, 3);
  assert.match(workflow, /draft: true/);
  assert.match(workflow, /permissions:\n      contents: write/);
  assert.doesNotMatch(workflow, /uses:\s+[^\n]+@v\d/);
  assert.ok([...workflow.matchAll(/uses:\s+[^\n]+@[a-f0-9]{40}(?:\s+#\s+v\d[^\n]*)?/g)].length >= 5);
  assert.doesNotMatch(workflow, /^\s+push:/m);
  assert.doesNotMatch(workflow, /run:[^\n]*\$\{\{\s*inputs\./);
  assert.doesNotMatch(workflow, /linux|ubuntu-latest.*build/i);
  console.log('PASS Release workflow is manual, tag-bound, two-platform, verifier-gated, and draft-only');

  const macDirectory = path.join(tempRoot, 'macos-arm64');
  const windowsDirectory = path.join(tempRoot, 'windows-x64');
  const macArtifacts = writeFixture('darwin-arm64', macDirectory, { includeOptional: true });
  const windowsArtifacts = writeFixture('win32-x64', windowsDirectory, { includeOptional: true });
  assert.deepEqual(collectReleaseArtifacts({ platform: 'darwin-arm64', version, directory: macDirectory }).artifacts, macArtifacts.sort());
  assert.deepEqual(collectReleaseArtifacts({ platform: 'win32-x64', version, directory: windowsDirectory }).artifacts, windowsArtifacts.sort());
  verifyChecksumManifest(macDirectory, path.join(macDirectory, 'SHA256SUMS.txt'), macArtifacts);
  console.log('PASS exact Windows/macOS artifact names and checksums');

  const missingDirectory = path.join(tempRoot, 'missing');
  writeFixture('darwin-arm64', missingDirectory);
  fs.rmSync(path.join(missingDirectory, getExpectedArtifacts('darwin-arm64', version).required[1]));
  assert.throws(() => collectReleaseArtifacts({ platform: 'darwin-arm64', version, directory: missingDirectory }), /Required release artifact/);
  console.log('PASS missing required artifact fails closed');

  const emptyDirectory = path.join(tempRoot, 'empty');
  writeFixture('win32-x64', emptyDirectory);
  fs.writeFileSync(path.join(emptyDirectory, getExpectedArtifacts('win32-x64', version).required[0]), '');
  assert.throws(() => collectReleaseArtifacts({ platform: 'win32-x64', version, directory: emptyDirectory }), /is empty/);
  console.log('PASS empty required artifact fails closed');

  const wrongVersionDirectory = path.join(tempRoot, 'wrong-version');
  fs.mkdirSync(wrongVersionDirectory);
  fs.writeFileSync(path.join(wrongVersionDirectory, 'offline-subtitle-factory-0.53.0-macos-arm64.dmg'), 'wrong');
  fs.writeFileSync(path.join(wrongVersionDirectory, 'offline-subtitle-factory-0.53.0-macos-arm64.zip'), 'wrong');
  assert.throws(() => collectReleaseArtifacts({ platform: 'darwin-arm64', version, directory: wrongVersionDirectory }), /Unexpected release artifact/);
  console.log('PASS wrong-version artifacts fail closed');

  const duplicateDirectory = path.join(tempRoot, 'duplicate');
  writeFixture('win32-x64', duplicateDirectory);
  fs.writeFileSync(path.join(duplicateDirectory, 'offline-subtitle-factory-setup-0.52.0.exe.copy'), 'duplicate');
  assert.throws(() => collectReleaseArtifacts({ platform: 'win32-x64', version, directory: duplicateDirectory }), /Unexpected release artifact/);
  console.log('PASS unexpected duplicate-like artifact fails closed');

  const tamperedDirectory = path.join(tempRoot, 'tampered');
  const tamperedArtifacts = writeFixture('win32-x64', tamperedDirectory);
  fs.appendFileSync(path.join(tamperedDirectory, tamperedArtifacts[0]), 'tamper');
  assert.throws(() => verifyChecksumManifest(tamperedDirectory, path.join(tamperedDirectory, 'SHA256SUMS.txt'), tamperedArtifacts), /Checksum mismatch/);
  console.log('PASS checksum mismatch fails closed');

  const metadataDirectory = path.join(tempRoot, 'metadata');
  writeFixture('win32-x64', metadataDirectory, { includeOptional: true });
  const setupName = getExpectedArtifacts('win32-x64', version).required[0];
  const portableName = getExpectedArtifacts('win32-x64', version).required[1];
  const setupHash = crypto.createHash('sha512').update(fs.readFileSync(path.join(metadataDirectory, setupName))).digest('base64');
  const portableHash = crypto.createHash('sha512').update(fs.readFileSync(path.join(metadataDirectory, portableName))).digest('base64');
  const metadataPath = path.join(metadataDirectory, 'latest.yml');
  const metadataContent = `version: ${version}\nfiles:\n  - url: ${setupName}\n    sha512: ${setupHash}\n  - url: ${portableName}\n    sha512: ${portableHash}\npath: ${setupName}\nsha512: ${setupHash}\n`;
  fs.writeFileSync(metadataPath, metadataContent);
  const metadataCollection = collectReleaseArtifacts({ platform: 'win32-x64', version, directory: metadataDirectory });
  verifyUpdaterMetadata(metadataCollection);
  fs.writeFileSync(metadataPath, metadataContent.replace(`sha512: ${portableHash}`, 'sha512: QUJD'));
  assert.throws(() => verifyUpdaterMetadata(metadataCollection), /SHA-512 does not match/);
  fs.writeFileSync(metadataPath, metadataContent.replace(`    sha512: ${portableHash}\n`, ''));
  assert.throws(() => verifyUpdaterMetadata(metadataCollection), /without a URL or SHA-512/);
  fs.writeFileSync(metadataPath, metadataContent.replace(`url: ${setupName}`, `url: https://attacker.invalid/${setupName}`));
  assert.throws(() => verifyUpdaterMetadata(metadataCollection), /Invalid updater asset URL/);
  console.log('PASS updater metadata requires matching version, asset URLs, and per-file/root SHA-512');

  const assemblyInput = path.join(tempRoot, 'assembly-input');
  writeFixture('darwin-arm64', path.join(assemblyInput, 'macos-arm64'));
  writeFixture('win32-x64', path.join(assemblyInput, 'windows-x64'));
  const output = path.join(tempRoot, 'release-assets');
  const assembled = assembleReleaseAssets({ inputDirectory: assemblyInput, outputDirectory: output, version, tag, sourceSha: sha });
  assert.equal(assembled.provenance.sourceSha, sha);
  assert.ok(fs.existsSync(path.join(output, 'BUILD-PROVENANCE.json')));
  verifyChecksumManifest(output, path.join(output, 'SHA256SUMS.txt'), assembled.assets);
  const provenance = JSON.parse(fs.readFileSync(path.join(output, 'BUILD-PROVENANCE.json'), 'utf8'));
  assert.equal(provenance.platforms.length, 2);
  assert.equal(provenance.platforms.flatMap((entry) => entry.artifacts).length, 4);
  assert.equal(validateReleaseProvenance(provenance, { tag, version, sourceSha: sha }), true);
  assert.throws(() => validateReleaseProvenance(provenance, { tag, version, sourceSha: 'b'.repeat(40) }), /does not match/);
  assert.throws(() => validateReleaseProvenance({ ...provenance, platforms: provenance.platforms.slice(0, 1) }, { tag, version, sourceSha: sha }), /exactly the macOS arm64 and Windows x64/);
  console.log('PASS combined release assets require both platforms and bind provenance to source SHA');

  const apiPaths = {
    tag: `repos/example/offline-subtitle-factory-app/commits/${tag}`,
    list: 'repos/example/offline-subtitle-factory-app/releases?per_page=10&page=1',
    release: 'repos/example/offline-subtitle-factory-app/releases/42',
  };
  const localReleaseAssets = fs.readdirSync(output).map((name) => {
    const bytes = fs.readFileSync(path.join(output, name));
    return { name, size: bytes.length, digest: `sha256:${crypto.createHash('sha256').update(bytes).digest('hex')}` };
  });
  const releasedraft = {
    tag_name: tag,
    draft: true,
    prerelease: false,
    assets: localReleaseAssets,
  };
  function mockGhApi({ resolvedTagSha = sha, releaseResult = { status: 1, stderr: 'HTTP 404: Not Found', stdout: '' } } = {}) {
    const calls = [];
    return {
      calls,
      ghApi(apiPath) {
        calls.push(apiPath);
        if (apiPath === apiPaths.tag) return { status: 0, stdout: JSON.stringify({ sha: resolvedTagSha }), stderr: '' };
        if (apiPath === apiPaths.list) {
          if (releaseResult.status && !releaseResult.stderr.includes('404')) return releaseResult;
          return { status: 0, stdout: JSON.stringify(releaseResult.status ? [] : [{ id: 42, tag_name: tag }]) };
        }
        if (apiPath === apiPaths.release) return releaseResult;
        throw new Error(`Unexpected GitHub API path: ${apiPath}`);
      },
    };
  }
  const baseEnvironment = {
    RELEASE_TAG: tag,
    RELEASE_VERSION: version,
    RELEASE_SOURCE_SHA: sha,
    GITHUB_REPOSITORY: 'example/offline-subtitle-factory-app',
    RELEASE_ASSETS_DIR: output,
  };
  const absentApi = mockGhApi();
  assert.match(runReleaseDraftChecker({ ...baseEnvironment, RELEASE_CHECK_MODE: 'assert-absent' }, absentApi.ghApi), /draft creation may proceed/);
  assert.deepEqual(absentApi.calls, [apiPaths.tag, apiPaths.list]);
  for (const mode of ['assert-absent', 'verify-draft']) {
    const failingTagApi = mockGhApi();
    failingTagApi.ghApi = (apiPath) => {
      failingTagApi.calls.push(apiPath);
      return { status: 1, stderr: 'HTTP 403: Forbidden', stdout: '' };
    };
    assert.throws(() => runReleaseDraftChecker({ ...baseEnvironment, RELEASE_CHECK_MODE: mode }, failingTagApi.ghApi), /Could not resolve the current remote commit/);
    assert.deepEqual(failingTagApi.calls, [apiPaths.tag]);
  }
  const failedAbsenceApi = mockGhApi({ releaseResult: { status: 1, stderr: 'HTTP 500: Server Error', stdout: '' } });
  assert.throws(() => runReleaseDraftChecker({ ...baseEnvironment, RELEASE_CHECK_MODE: 'assert-absent' }, failedAbsenceApi.ghApi), /Could not confirm/);
  const draftApi = mockGhApi({ releaseResult: { status: 0, stdout: JSON.stringify(releasedraft), stderr: '' } });
  assert.match(runReleaseDraftChecker({ ...baseEnvironment, RELEASE_CHECK_MODE: 'verify-draft' }, draftApi.ghApi), /Draft Release verified/);
  assert.deepEqual(draftApi.calls, [apiPaths.tag, apiPaths.list, apiPaths.release]);
  assert.throws(() => runReleaseDraftChecker({ ...baseEnvironment, RELEASE_CHECK_MODE: 'assert-absent' }, draftApi.ghApi), /already exists/);
  const pageTwo = (url) => url === apiPaths.list
    ? { status: 0, stdout: JSON.stringify(Array.from({ length: 10 }, (_, i) => ({ id: i+1, tag_name: 'old' + i }))) }
    : draftApi.ghApi(url.replace('page=2', 'page=1'));
  assert.throws(() => runReleaseDraftChecker({ ...baseEnvironment, RELEASE_CHECK_MODE: 'assert-absent' }, pageTwo), /already exists/);
  for (const mode of ['assert-absent', 'verify-draft']) {
    const movedTagApi = mockGhApi({ resolvedTagSha: 'b'.repeat(40) });
    assert.throws(() => runReleaseDraftChecker({ ...baseEnvironment, RELEASE_CHECK_MODE: mode }, movedTagApi.ghApi), /no longer resolves/);
    assert.deepEqual(movedTagApi.calls, [apiPaths.tag]);
  }
  const savedProvenance = fs.readFileSync(path.join(output, 'BUILD-PROVENANCE.json'), 'utf8');
  for (const mode of ['assert-absent', 'verify-draft']) {
    for (const [field, value] of [['tag', 'v0.51.9'], ['version', '0.51.9'], ['sourceSha', 'b'.repeat(40)]]) {
      fs.writeFileSync(path.join(output, 'BUILD-PROVENANCE.json'), JSON.stringify({ ...provenance, [field]: value }));
      const mismatchApi = mockGhApi();
      assert.throws(() => runReleaseDraftChecker({ ...baseEnvironment, RELEASE_CHECK_MODE: mode }, mismatchApi.ghApi), /Local release provenance is invalid/);
      assert.equal(mismatchApi.calls.length, 0);
    }
  }
  fs.writeFileSync(path.join(output, 'BUILD-PROVENANCE.json'), savedProvenance);
  if (process.platform !== 'win32') {
    const fakeGhBin = path.join(tempRoot, 'fake-gh-bin');
    fs.mkdirSync(fakeGhBin);
    const fakeGhPath = path.join(fakeGhBin, 'gh');
    fs.writeFileSync(fakeGhPath, '#!/usr/bin/env node\nconst entries = JSON.parse(process.env.OSF_TEST_GH_FIXTURES);\nconst result = entries[process.argv[3]];\nif (!result) { process.stderr.write("Unexpected fake GitHub API request\\n"); process.exit(2); }\nif (result.stdout) process.stdout.write(result.stdout);\nif (result.stderr) process.stderr.write(result.stderr);\nprocess.exit(result.status);\n', { mode: 0o755 });
    const runWithFakeGh = (mode, responses) => spawnSync(process.execPath, [fileURLToPath(new URL('./check-release-draft.mjs', import.meta.url))], {
      encoding: 'utf8',
      env: {
        PATH: `${fakeGhBin}${path.delimiter}${process.env.PATH || ''}`,
        RELEASE_CHECK_MODE: mode,
        RELEASE_TAG: tag,
        RELEASE_VERSION: version,
        RELEASE_SOURCE_SHA: sha,
        GITHUB_REPOSITORY: 'example/offline-subtitle-factory-app',
        RELEASE_ASSETS_DIR: output,
        OSF_TEST_GH_FIXTURES: JSON.stringify(responses),
      },
    });
    const absentCli = runWithFakeGh('assert-absent', {
      [apiPaths.tag]: { status: 0, stdout: JSON.stringify({ sha }), stderr: '' },
      [apiPaths.list]: { status: 0, stdout: '[]', stderr: '' },
    });
    assert.equal(absentCli.status, 0, absentCli.stderr);
    const movedCli = runWithFakeGh('verify-draft', {
      [apiPaths.tag]: { status: 0, stdout: JSON.stringify({ sha: 'b'.repeat(40) }), stderr: '' },
    });
    assert.equal(movedCli.status, 1);
    assert.match(movedCli.stderr, /no longer resolves/);
    console.log('PASS production draft checker CLI works against a local fake gh executable');
  } else {
    console.log('SKIP production draft checker CLI fixture on Windows; injected API checker cases cover both modes');
  }
  console.log('PASS draft checker validates remote tag and local provenance in both modes using mocked GitHub API responses');

  const missingPlatformInput = path.join(tempRoot, 'missing-platform-input');
  writeFixture('darwin-arm64', path.join(missingPlatformInput, 'macos-arm64'));
  assert.throws(() => assembleReleaseAssets({ inputDirectory: missingPlatformInput, outputDirectory: path.join(tempRoot, 'never-created'), version, tag, sourceSha: sha }), /does not exist/);
  assert.equal(fs.existsSync(path.join(tempRoot, 'never-created')), false);
  console.log('PASS release assembly fails if either platform artifact set is absent');

  assert.equal(crypto.createHash('sha256').update('fixture').digest('hex').length, 64);
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
