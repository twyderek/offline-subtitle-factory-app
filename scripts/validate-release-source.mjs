import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateReleaseIdentity } from '../lib/release-pipeline.mjs';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = process.env.RELEASE_TAG || '';
const ref = process.env.GITHUB_REF || '';
const packageJson = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'));

function gitValue(args) {
  const result = spawnSync('git', args, { cwd: appDir, encoding: 'utf8', windowsHide: true });
  if (result.error || result.status !== 0) throw new Error(`git ${args[0]} failed.`);
  return result.stdout.trim();
}

try {
  if (!/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag)) {
    throw new Error('Release tag must be a stable vMAJOR.MINOR.PATCH tag.');
  }
  if (ref !== `refs/tags/${tag}`) throw new Error(`Workflow ref must be refs/tags/${tag}.`);
  const headSha = gitValue(['rev-parse', 'HEAD']);
  const tagSha = gitValue(['rev-parse', '--verify', `refs/tags/${tag}^{commit}`]);
  const release = validateReleaseIdentity({
    tag,
    ref,
    packageVersion: packageJson.version,
    headSha,
    tagSha,
  });
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `tag=${release.tag}\nversion=${release.version}\nsource_sha=${release.sourceSha}\n`);
  }
  console.log(`Release source validated: ${release.tag} at ${release.sourceSha}`);
} catch (error) {
  console.error(`[release] ${error.message}`);
  process.exitCode = 1;
}
