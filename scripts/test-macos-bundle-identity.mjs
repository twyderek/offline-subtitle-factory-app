import assert from 'node:assert/strict';
import { normalizeBundleExecutableName } from '../lib/macos-bundle-identity.mjs';

for (const value of [null, undefined, '', '   ', '.', '..', '.hidden', '../App', 'folder/App', 'folder\\App', 'name\nvalue', `x${'a'.repeat(255)}`]) {
  assert.equal(normalizeBundleExecutableName(value), null, `expected invalid executable name: ${String(value)}`);
}
for (const value of ['離線字幕工廠', 'Offline-Subtitle_Factory', 'Helper (GPU)']) {
  assert.equal(normalizeBundleExecutableName(value), value);
}
console.log('PASS packaged bundle executable names reject path, control-character, and oversized values');
