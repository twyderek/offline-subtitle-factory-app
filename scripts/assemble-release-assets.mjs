#!/usr/bin/env node
import { assembleReleaseAssets } from '../lib/release-pipeline.mjs';

function parseOptions(args) {
  const options = {};
  for (const arg of args) {
    const match = /^--([^=]+)=(.*)$/.exec(arg);
    if (!match) throw new Error(`Expected --name=value argument, received ${arg}`);
    options[match[1]] = match[2];
  }
  return options;
}

try {
  const options = parseOptions(process.argv.slice(2));
  const result = assembleReleaseAssets({
    inputDirectory: options.input,
    outputDirectory: options.output,
    version: options.version,
    tag: options.tag,
    sourceSha: options['source-sha'],
  });
  console.log(`Release assets assembled: ${result.assets.length} asset(s) in ${result.output}`);
} catch (error) {
  console.error(`[release] ${error.message}`);
  process.exitCode = 1;
}
