#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkReleaseDraft } from '../lib/release-draft-check.mjs';

function runGhApi(apiPath) {
  return spawnSync('gh', ['api', apiPath], {
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: apiPath.includes('/releases/tags/') ? 8 * 1024 * 1024 : 1024 * 1024,
  });
}

export function runReleaseDraftChecker(env = process.env, ghApi = runGhApi) {
  return checkReleaseDraft({
    mode: env.RELEASE_CHECK_MODE || '',
    tag: env.RELEASE_TAG || '',
    version: env.RELEASE_VERSION || '',
    sourceSha: env.RELEASE_SOURCE_SHA || '',
    repository: env.GITHUB_REPOSITORY || '',
    releaseDirectory: path.resolve(env.RELEASE_ASSETS_DIR || 'release-assets'),
    ghApi,
  });
}

const scriptPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : '';
if (import.meta.url === scriptPath) {
  try {
    console.log(runReleaseDraftChecker());
  } catch (error) {
    console.error(`[release] ${error.message}`);
    process.exitCode = 1;
  }
}
