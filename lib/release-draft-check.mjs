import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  getExpectedArtifacts,
  validateReleaseProvenance,
  validateReleaseSourceSha,
} from './release-pipeline.mjs';

function fail(message) {
  throw new Error(message);
}

export function checkReleaseDraft({ mode, tag, version, sourceSha, repository, releaseDirectory, ghApi }) {
  if (!['assert-absent', 'verify-draft'].includes(mode)) fail('Mode must be assert-absent or verify-draft.');
  if (!/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag || '') || tag !== `v${version}`) {
    fail('Release tag and version are invalid or inconsistent.');
  }
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository || '')) fail('GitHub repository is missing or invalid.');
  if (!/^[a-f0-9]{40,64}$/i.test(sourceSha || '')) fail('Validated release source SHA is missing or invalid.');
  if (typeof ghApi !== 'function') fail('A GitHub API caller is required.');

  const root = path.resolve(releaseDirectory || 'release-assets');
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) fail('Local release asset directory is missing.');
  const provenancePath = path.join(root, 'BUILD-PROVENANCE.json');
  if (!fs.existsSync(provenancePath) || !fs.lstatSync(provenancePath).isFile()) fail('Local release provenance file is missing or unsafe.');
  let provenance;
  try {
    provenance = JSON.parse(fs.readFileSync(provenancePath, 'utf8'));
    validateReleaseProvenance(provenance, { tag, version, sourceSha });
  } catch (error) {
    fail(`Local release provenance is invalid: ${error.message}`);
  }

  const tagApiPath = `repos/${repository}/commits/${encodeURIComponent(tag)}`;
  const tagResult = ghApi(tagApiPath);
  if (!tagResult || tagResult.error || tagResult.status !== 0) fail(`Could not resolve the current remote commit for tag ${tag}.`);
  try {
    const resolvedTagSha = JSON.parse(tagResult.stdout).sha;
    validateReleaseSourceSha({ tag, version, sourceSha, resolvedTagSha });
  } catch (error) {
    fail(`Remote release tag validation failed: ${error.message}`);
  }

  // The tag endpoint can return 404 for a draft. List with the release
  // token and fetch the unique match by ID before comparing its assets.
  const releasesPath = `repos/${repository}/releases`;
  let releaseId;
  for (let page = 1; ; page++) {
    const response = ghApi(`${releasesPath}?per_page=10&page=${page}`);
    if (response?.status !== 0 || response.error) fail('Could not confirm existing GitHub releases.');
    const rows = JSON.parse(response.stdout);
    if (!Array.isArray(rows)) fail('Invalid GitHub releases list.');
    for (const row of rows) {
      if (typeof row?.tag_name !== 'string' || !Number.isSafeInteger(row.id) || row.id <= 0) fail('Invalid release metadata.');
      if (row.tag_name !== tag) continue;
      if (mode === 'assert-absent') fail(`A GitHub Release already exists for ${tag}; refusing to overwrite it.`);
      if (releaseId) fail('Multiple releases match this tag.');
      releaseId = row.id;
    }
    if (rows.length < 10) break;
  }
  if (mode === 'assert-absent') return `No GitHub Release exists for ${tag}; draft creation may proceed.`;
  if (!releaseId) fail('No draft Release found for this tag.');
  const result = ghApi(`${releasesPath}/${releaseId}`);
  if (!result || result.error || result.status !== 0) fail(`Could not read the created draft Release for ${tag}.`);

  let release;
  try {
    release = JSON.parse(result.stdout);
  } catch {
    fail(`Could not parse the created draft Release for ${tag}.`);
  }
  if (release.tag_name !== tag || release.draft !== true || release.prerelease !== false) {
    fail('Created GitHub Release does not match the expected tag, draft, and stable-release state.');
  }

  const localAssets = fs.readdirSync(root, { withFileTypes: true }).map((entry) => {
    if (!entry.isFile()) fail(`Unexpected non-file in release assets: ${entry.name}`);
    const bytes = fs.readFileSync(path.join(root, entry.name));
    return {
      name: entry.name,
      size: bytes.length,
      digest: `sha256:${crypto.createHash('sha256').update(bytes).digest('hex')}`,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
  const remoteAssets = [...(release.assets || [])].map(({ name, size, digest }) => ({ name, size, digest })).sort((a, b) => a.name.localeCompare(b.name));
  if (JSON.stringify(localAssets) !== JSON.stringify(remoteAssets)) {
    fail('GitHub draft asset names, sizes, or SHA-256 digests differ from the locally verified release set.');
  }

  const names = new Set(localAssets.map((asset) => asset.name));
  for (const platform of ['darwin-arm64', 'win32-x64']) {
    const expected = getExpectedArtifacts(platform, version);
    for (const name of expected.required) {
      if (!names.has(name)) fail(`Draft is missing required ${platform} asset ${name}.`);
    }
  }
  return `Draft Release verified: ${tag}; ${localAssets.length} asset(s), all names, sizes, and SHA-256 digests match.`;
}
