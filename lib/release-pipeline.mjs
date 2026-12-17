import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const COMMIT_RE = /^[a-f0-9]{40,64}$/i;
const STABLE_VERSION_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

const PLATFORM_DEFINITIONS = {
  'darwin-arm64': (version) => ({
    required: [
      `offline-subtitle-factory-${version}-macos-arm64.dmg`,
      `offline-subtitle-factory-${version}-macos-arm64.zip`,
    ],
    optional: [
      `offline-subtitle-factory-${version}-macos-arm64.dmg.blockmap`,
      `offline-subtitle-factory-${version}-macos-arm64.zip.blockmap`,
      'latest-mac.yml',
    ],
  }),
  'win32-x64': (version) => ({
    required: [
      `offline-subtitle-factory-setup-${version}.exe`,
      `offline-subtitle-factory-portable-${version}.exe`,
    ],
    optional: [
      `offline-subtitle-factory-setup-${version}.exe.blockmap`,
      `offline-subtitle-factory-portable-${version}.exe.blockmap`,
      'latest.yml',
    ],
  }),
};

export function validateReleaseIdentity({ tag, ref, packageVersion, headSha, tagSha }) {
  if (typeof tag !== 'string' || !/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag)) {
    throw new Error('Release tag must be a stable vMAJOR.MINOR.PATCH tag.');
  }
  const version = tag.slice(1);
  if (!STABLE_VERSION_RE.test(packageVersion || '') || packageVersion !== version) {
    throw new Error(`Tag ${tag} does not match package version ${packageVersion || '(missing)'}.`);
  }
  if (ref !== `refs/tags/${tag}`) {
    throw new Error(`Workflow ref must be refs/tags/${tag}.`);
  }
  if (!COMMIT_RE.test(headSha || '') || !COMMIT_RE.test(tagSha || '') || headSha.toLowerCase() !== tagSha.toLowerCase()) {
    throw new Error('Checked out source commit does not match the release tag commit.');
  }
  return { tag, version, sourceSha: headSha.toLowerCase() };
}

export function validateReleaseSourceSha({ tag, version, sourceSha, resolvedTagSha }) {
  if (typeof tag !== 'string' || !/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag) || tag !== `v${version}`) {
    throw new Error('Release tag and version are invalid or inconsistent.');
  }
  if (!COMMIT_RE.test(sourceSha || '') || !COMMIT_RE.test(resolvedTagSha || '') || sourceSha.toLowerCase() !== resolvedTagSha.toLowerCase()) {
    throw new Error(`Remote tag ${tag} no longer resolves to the validated source commit.`);
  }
  return sourceSha.toLowerCase();
}

export function validateReleaseProvenance(provenance, { tag, version, sourceSha }) {
  if (!provenance || typeof provenance !== 'object' || Array.isArray(provenance)
      || provenance.schema !== 'offline-subtitle-factory.release-provenance.v1'
      || provenance.tag !== tag || provenance.version !== version
      || !COMMIT_RE.test(sourceSha || '')
      || !COMMIT_RE.test(provenance.sourceSha || '')
      || provenance.sourceSha.toLowerCase() !== sourceSha.toLowerCase()) {
    throw new Error('Release provenance does not match the validated tag, version, and source commit.');
  }
  const platforms = Array.isArray(provenance.platforms) ? provenance.platforms.map((entry) => entry?.platform).sort() : [];
  if (JSON.stringify(platforms) !== JSON.stringify(['darwin-arm64', 'win32-x64'])) {
    throw new Error('Release provenance must contain exactly the macOS arm64 and Windows x64 builds.');
  }
  return true;
}

export function getExpectedArtifacts(platform, version) {
  if (!STABLE_VERSION_RE.test(version || '')) throw new Error(`Invalid release version: ${version}`);
  const definition = PLATFORM_DEFINITIONS[platform];
  if (!definition) throw new Error(`Unsupported release platform: ${platform}`);
  return definition(version);
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function sha512File(filePath) {
  return crypto.createHash('sha512').update(fs.readFileSync(filePath)).digest('base64');
}

function parseUpdaterAssetName(value) {
  const unquoted = value.replace(/^(['"])(.*)\1$/, '$2').trim();
  if (!unquoted || unquoted !== path.posix.basename(unquoted) || /[\\/?#%:]/.test(unquoted)) {
    throw new Error(`Invalid updater asset URL: ${value}`);
  }
  return unquoted;
}

export function verifyUpdaterMetadata(collection) {
  const names = new Set(collection.artifacts);
  const updaterAssets = new Set([...collection.required, ...collection.artifacts.filter((name) => name.endsWith('.blockmap'))]);
  for (const metadataName of ['latest.yml', 'latest-mac.yml']) {
    if (!names.has(metadataName)) continue;
    const content = fs.readFileSync(path.join(collection.root, metadataName), 'utf8');
    const declaredVersion = /^version:\s*(\S+)\s*$/m.exec(content)?.[1];
    if (declaredVersion !== collection.version) {
      throw new Error(`${metadataName} does not declare release version ${collection.version}.`);
    }

    const fileEntries = [];
    let inFiles = false;
    let current = null;
    for (const line of content.split(/\r?\n/)) {
      if (/^files:\s*$/.test(line)) {
        inFiles = true;
        continue;
      }
      if (inFiles && /^\S/.test(line)) {
        if (current) fileEntries.push(current);
        current = null;
        inFiles = false;
      }
      if (!inFiles) continue;
      const urlMatch = /^\s*-\s+url:\s*(.*?)\s*$/.exec(line);
      if (urlMatch) {
        if (current) fileEntries.push(current);
        current = { url: urlMatch[1] };
        continue;
      }
      const hashMatch = /^\s+sha512:\s*(.*?)\s*$/.exec(line);
      if (hashMatch && current) current.sha512 = hashMatch[1];
    }
    if (current) fileEntries.push(current);
    if (!fileEntries.length) throw new Error(`${metadataName} has no updater file entries.`);

    for (const entry of fileEntries) {
      if (!entry.url || !/^[A-Za-z0-9+/]+={0,2}$/.test(entry.sha512 || '')) {
        throw new Error(`${metadataName} contains an updater entry without a URL or SHA-512.`);
      }
      const name = parseUpdaterAssetName(entry.url);
      if (!updaterAssets.has(name)) throw new Error(`${metadataName} references a missing or unexpected release asset: ${name}.`);
      if (sha512File(path.join(collection.root, name)) !== entry.sha512) throw new Error(`${metadataName} SHA-512 does not match ${name}.`);
    }

    const rootPath = /^path:\s*(.*?)\s*$/m.exec(content)?.[1];
    const rootSha512 = /^sha512:\s*(.*?)\s*$/m.exec(content)?.[1];
    if (!rootPath || !/^[A-Za-z0-9+/]+={0,2}$/.test(rootSha512 || '')) {
      throw new Error(`${metadataName} is missing its primary path or SHA-512.`);
    }
    const primaryName = parseUpdaterAssetName(rootPath);
    if (!updaterAssets.has(primaryName)) throw new Error(`${metadataName} primary path references a missing or unexpected release asset: ${primaryName}.`);
    if (sha512File(path.join(collection.root, primaryName)) !== rootSha512) {
      throw new Error(`${metadataName} primary SHA-512 does not match ${primaryName}.`);
    }
  }
}

function isReleaseCandidate(name) {
  return name.startsWith('offline-subtitle-factory-')
    || (name.startsWith('latest') && name.endsWith('.yml'));
}

function assertSafeRegularFile(filePath, label) {
  const stat = fs.lstatSync(filePath);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`${label} must be a regular file.`);
  if (stat.size <= 0) throw new Error(`${label} is empty.`);
  return stat;
}

export function collectReleaseArtifacts({ platform, version, directory }) {
  const { required, optional } = getExpectedArtifacts(platform, version);
  const root = path.resolve(directory);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new Error(`Artifact directory does not exist: ${root}`);
  const entries = fs.readdirSync(root, { withFileTypes: true });
  const candidateNames = entries.map((entry) => entry.name).filter(isReleaseCandidate).sort();
  const allowed = new Set([...required, ...optional]);
  const unexpected = candidateNames.filter((name) => !allowed.has(name));
  if (unexpected.length) throw new Error(`Unexpected release artifact(s): ${unexpected.join(', ')}`);

  const missing = required.filter((name) => !candidateNames.includes(name));
  if (missing.length) throw new Error(`Required release artifact(s) missing: ${missing.join(', ')}`);

  const artifacts = [...required, ...optional.filter((name) => candidateNames.includes(name))].sort();
  for (const name of artifacts) assertSafeRegularFile(path.join(root, name), name);
  return { root, platform, version, required: [...required], artifacts };
}

export function createChecksumManifest(directory, artifactNames) {
  const root = path.resolve(directory);
  const names = [...new Set(artifactNames)].sort();
  if (!names.length) throw new Error('Cannot create an empty checksum manifest.');
  return `${names.map((name) => {
    if (path.basename(name) !== name || name.includes('\n') || name.includes('\r')) throw new Error(`Unsafe artifact name: ${name}`);
    const filePath = path.join(root, name);
    assertSafeRegularFile(filePath, name);
    return `${sha256File(filePath)} *${name}`;
  }).join('\n')}\n`;
}

export function verifyChecksumManifest(directory, manifestPath, artifactNames) {
  const root = path.resolve(directory);
  const manifest = fs.readFileSync(manifestPath, 'utf8');
  const rows = manifest.trimEnd().split(/\r?\n/);
  const parsed = [];
  for (const row of rows) {
    const match = /^([a-f0-9]{64}) \*(.+)$/i.exec(row);
    if (!match) throw new Error(`Malformed checksum row: ${row}`);
    parsed.push({ sha256: match[1].toLowerCase(), name: match[2] });
  }
  const expectedNames = [...artifactNames].sort();
  const actualNames = parsed.map((entry) => entry.name).sort();
  if (new Set(actualNames).size !== actualNames.length) throw new Error('Checksum manifest contains duplicate filenames.');
  if (JSON.stringify(actualNames) !== JSON.stringify(expectedNames)) throw new Error('Checksum manifest does not cover exactly the release artifacts.');
  for (const entry of parsed) {
    if (path.basename(entry.name) !== entry.name) throw new Error(`Unsafe checksum filename: ${entry.name}`);
    const filePath = path.join(root, entry.name);
    assertSafeRegularFile(filePath, entry.name);
    if (sha256File(filePath) !== entry.sha256) throw new Error(`Checksum mismatch: ${entry.name}`);
  }
  return true;
}

function writeExclusiveText(filePath, content) {
  fs.writeFileSync(filePath, content, { flag: 'wx', mode: 0o644 });
}

export function assembleReleaseAssets({ inputDirectory, outputDirectory, version, tag, sourceSha }) {
  if (!STABLE_VERSION_RE.test(version || '') || tag !== `v${version}`) throw new Error('Release tag and version do not match.');
  if (!COMMIT_RE.test(sourceSha || '')) throw new Error('Release source SHA is invalid.');
  const input = path.resolve(inputDirectory);
  const output = path.resolve(outputDirectory);
  if (fs.existsSync(output)) throw new Error(`Release output already exists: ${output}`);
  const platformDirectories = [
    ['darwin-arm64', 'macos-arm64'],
    ['win32-x64', 'windows-x64'],
  ];
  const allNames = [];
  const provenancePlatforms = [];
  for (const [platform, folder] of platformDirectories) {
    const sourceDirectory = path.join(input, folder);
    const collection = collectReleaseArtifacts({ platform, version, directory: sourceDirectory });
    verifyChecksumManifest(sourceDirectory, path.join(sourceDirectory, 'SHA256SUMS.txt'), collection.artifacts);
    provenancePlatforms.push({ platform, collection });
    allNames.push(...collection.artifacts);
  }
  if (new Set(allNames).size !== allNames.length) throw new Error('Platform artifacts have colliding filenames.');

  fs.mkdirSync(output, { recursive: true });
  for (const { collection } of provenancePlatforms) {
    for (const name of collection.artifacts) {
      fs.copyFileSync(path.join(collection.root, name), path.join(output, name), fs.constants.COPYFILE_EXCL);
    }
  }
  const provenance = {
    schema: 'offline-subtitle-factory.release-provenance.v1',
    tag,
    version,
    sourceSha: sourceSha.toLowerCase(),
    platforms: provenancePlatforms.map(({ platform, collection }) => ({
      platform,
      artifacts: collection.artifacts.map((name) => {
        const filePath = path.join(output, name);
        const stat = fs.statSync(filePath);
        return { name, size: stat.size, sha256: sha256File(filePath) };
      }),
    })),
  };
  writeExclusiveText(path.join(output, 'BUILD-PROVENANCE.json'), `${JSON.stringify(provenance, null, 2)}\n`);
  const checksumNames = [...allNames, 'BUILD-PROVENANCE.json'];
  writeExclusiveText(path.join(output, 'SHA256SUMS.txt'), createChecksumManifest(output, checksumNames));
  verifyChecksumManifest(output, path.join(output, 'SHA256SUMS.txt'), checksumNames);
  return { output, assets: [...checksumNames].sort(), provenance };
}
