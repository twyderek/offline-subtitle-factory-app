#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {
  collectReleaseArtifacts,
  verifyChecksumManifest,
} from '../lib/release-pipeline.mjs';

function optionsFrom(args) {
  const options = {};
  for (const arg of args) {
    const match = /^--([^=]+)=(.*)$/.exec(arg);
    if (!match) throw new Error(`Expected --name=value argument, received ${arg}`);
    options[match[1]] = match[2];
  }
  return options;
}

try {
  const options = optionsFrom(process.argv.slice(2));
  const collection = collectReleaseArtifacts({ platform: options.platform, version: options.version, directory: options.input });
  verifyChecksumManifest(collection.root, path.join(collection.root, 'SHA256SUMS.txt'), collection.artifacts);
  const output = path.resolve(options.output);
  if (fs.existsSync(output)) throw new Error(`Platform artifact staging output already exists: ${output}`);
  fs.mkdirSync(output, { recursive: true });
  for (const name of collection.artifacts) fs.copyFileSync(path.join(collection.root, name), path.join(output, name), fs.constants.COPYFILE_EXCL);
  fs.copyFileSync(path.join(collection.root, 'SHA256SUMS.txt'), path.join(output, 'SHA256SUMS.txt'), fs.constants.COPYFILE_EXCL);
  console.log(`Staged ${collection.artifacts.length} ${collection.platform} artifact(s).`);
} catch (error) {
  console.error(`[release] ${error.message}`);
  process.exitCode = 1;
}
