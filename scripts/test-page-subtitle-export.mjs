import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseEcmxPageIndex } from '../lib/ecmx-page-index.mjs';
import { mapBilingualCuesFromTrim, mapBilingualCuesToTrim, mapPageRangesToCurrentTimeline, safePageSubtitleFilename, splitBilingualCuesByPage } from '../lib/page-subtitle-split.mjs';
import {
  cleanupStalePageSubtitleStaging,
  createExportId,
  listCompletedPageSubtitleExports,
  loadPageIndex,
  resolveCompletedPageSubtitleExportDirectory,
  resolveCompletedPageSubtitleFile,
  savePageIndex,
  writePageSubtitleExport,
} from '../lib/page-subtitle-storage.mjs';

const sample = `var config = {"title":"課程章節","duration":34,"index":[{"time":-1,"title":"attachment"},{"time":0,"title":"導論","indent":0},{"time":6699,"title":"目標","indent":1},{"time":15699,"title":"內容"},{"time":30299,"title":"總結"}]};`;
const parsed = parseEcmxPageIndex(sample, { sourceDuration: 34, sourceVideoName: 'lesson.mp4' });
assert.equal(parsed.title, '課程章節');
assert.equal(parsed.sourceVideoName, 'lesson.mp4');
assert.equal(parsed.ignoredNegativeIndexes, 1);
assert.deepEqual(parsed.pages.map(({ start, end }) => [start, end]), [[0, 6.699], [6.699, 15.699], [15.699, 30.299], [30.299, 34]]);
assert.equal(parsed.pages[1].indent, 1);
assert.equal(parsed.durationMismatch, false);
assert.equal(parseEcmxPageIndex(`\uFEFF${sample}`, { sourceDuration: 34 }).pages.length, 4, '應接受 UTF-8 BOM');
assert.equal(parseEcmxPageIndex(sample, { sourceDuration: 35 }).durationMismatch, true, '宣告與實際時長差異須回報');

const parseRows = (index) => parseEcmxPageIndex('var config = ' + JSON.stringify({ title: 'x', duration: 10, index }), { sourceDuration: 10 });
const stringRows = parseRows([{ time: '-1' }, { time: '0', indent: '0' }, { time: '5000', indent: '1' }]);
assert.deepEqual(stringRows, parseRows([{ time: -1 }, { time: 0, indent: 0 }, { time: 5000, indent: 1 }]));
for (const invalid of ['', ' ', '1e2', '0x10', '2ms', '1.2', '9007199254740992', false, []]) {
  assert.throws(() => parseRows([{ time: invalid }]), /時間無效/);
  assert.throws(() => parseRows([{ time: 0, indent: invalid }]), /縮排值無效/);
}
assert.throws(() => parseRows([{ time: '0' }, { time: 0 }]), /遞增/);
assert.throws(() => parseRows([{ time: '10000' }]), /超出/);
assert.throws(() => parseRows([{ time: '0', indent: '1001' }]), /縮排值無效/);

for (const source of [
  `var config = {"title":"x","duration":10,"index":[{"time":0}]}; alert(1);`,
  `var config = {"title":"x","duration":10,"index":[{"time":0}]}; var config = {};`,
  `const config = {"title":"x","duration":10,"index":[{"time":0}]};`,
  `var config = {"title":"x","duration":10,"index":[{"time":0},]};`,
]) assert.throws(() => parseEcmxPageIndex(source, { sourceDuration: 10 }), /格式|JSON/);
assert.throws(() => parseEcmxPageIndex(sample, { sourceDuration: 0 }), /有效時長/);
assert.throws(() => parseEcmxPageIndex('var config = {"title":"x","duration":10,"index":[]};', { sourceDuration: 10 }), /index/);
assert.throws(() => parseEcmxPageIndex('var config = {"title":"x","duration":10,"index":[{"time":0},{"time":0}]}', { sourceDuration: 10 }), /遞增/);
assert.throws(() => parseEcmxPageIndex('var config = {"title":"x","duration":10,"index":[{"time":10000}]}', { sourceDuration: 10 }), /超出/);

const mapped = mapPageRangesToCurrentTimeline(parsed.pages, { appliedAt: '2026-01-01T00:00:00Z', in: 5, out: 20 });
assert.deepEqual(mapped.map(({ start, end }) => [start, end]), [[0, 1.699], [1.699, 10.699], [10.699, 15]]);
assert.equal(mapPageRangesToCurrentTimeline(parsed.pages, { appliedAt: '2026-01-01T00:00:00Z', in: 40, out: 50 }).length, 0);
assert.throws(() => mapPageRangesToCurrentTimeline(parsed.pages, { appliedAt: 'now', in: 2, out: 1 }), /修剪時間範圍/);

const trimMappedCues = mapBilingualCuesToTrim([
  { id: 1, start: 0.5, end: 1.5, sourceText: 'source A', translatedText: '譯文甲' },
  { id: 2, start: 1.5, end: 2.5, sourceText: 'source B', translatedText: '譯文乙' },
  { id: 3, start: 2.5, end: 3.5, sourceText: 'source C', translatedText: '譯文丙' },
  { id: 4, start: 3.01, end: 3.2, sourceText: 'outside', translatedText: '範圍外' },
], { appliedAt: '2026-01-01T00:00:00Z', in: 1, out: 3 });
assert.deepEqual(trimMappedCues.map(({ start, end }) => [start, end]), [[0, 0.5], [0.5, 1.5], [1.5, 2]]);
assert.equal(trimMappedCues[1].translatedText, '譯文乙', '時間映射須保留雙語文字');
const restoredTrimCues = mapBilingualCuesFromTrim(trimMappedCues, { appliedAt: '2026-01-01T00:00:00Z', in: 1, out: 3 });
assert.deepEqual(restoredTrimCues.map(({ start, end }) => [start, end]), [[1, 1.5], [1.5, 2.5], [2.5, 3]], '還原原片時須把修剪後 cue 加回 trim-in');
assert.equal(restoredTrimCues[1].translatedText, '譯文乙', '還原修剪時間軸須保留譯文');
assert.throws(() => mapBilingualCuesFromTrim(trimMappedCues, { appliedAt: 'now', in: -1, out: 3 }), /修剪時間範圍/);

const bilingualCues = [
  { start: 6.5, end: 6.9, sourceText: 'crossing source', translatedText: '跨頁原文' },
  { start: 7, end: 8, sourceText: 'inside source', translatedText: '頁內原文' },
];
assert.equal(mapBilingualCuesToTrim(bilingualCues, null).length, bilingualCues.length, '未修剪時間軸不可改變');
const split = splitBilingualCuesByPage(bilingualCues, parsed.pages.slice(0, 2), { timeMode: 'video' });
for (const timeMode of ['page-zero', 'video']) {
  const [fraction] = splitBilingualCuesByPage([{ start: 2.361, end: 11.681, text: 'ms' }],
    [{ start: 0, end: 11.681 }], { timeMode });
  assert.match(fraction.srt, /00:00:02,361 --> 00:00:11,681/);
}
const localPage = splitBilingualCuesByPage([
  { start: 4, end: 12.88, sourceText: 'A' },
  { start: 12.88, end: 16, sourceText: 'B' },
], [{ start: 5, end: 15 }])[0];
assert.deepEqual([localPage.firstStart, localPage.lastEnd], [5, 15]);
const sparse = splitBilingualCuesByPage([
  { start: 8, end: 19, text: 'long' }, { start: 6, end: 7, text: 'early' }
], [{ start: 0, end: 5 }, { start: 5, end: 15 }, { start: 17, end: 18 }, { start: 18, end: 20 }]);
assert.deepEqual(sparse.map(p => [p.firstStart, p.lastEnd, p.crossPageCueCount]),
  [[null, null, 0], [6, 15, 1], [17, 18, 1], [18, 19, 1]]);
assert.throws(() => splitBilingualCuesByPage([], [{ start: 0, end: 6 }, { start: 5, end: 15 }]), /重疊/);
assert.throws(() => splitBilingualCuesByPage([], [{ start: 5, end: 5.0001 }]), /長度/);
assert.match(localPage.srt, /00:00:00,000 --> 00:00:07,880/);
assert.match(localPage.srt, /00:00:07,880 --> 00:00:10,000/);
assert.deepEqual(splitBilingualCuesByPage([{ start: 15.999, end: 17, sourceText: 'late' }],
  [{ start: 15.25, end: 16.25 }])[0].cues.map(c => [c.start, c.end]), [[0.749, 1]]);
assert.equal(split[0].cueCount, 1);
assert.equal(split[0].crossPageCueCount, 1);
assert.equal(split[1].cueCount, 2);
assert.equal(split[1].crossPageCueCount, 1);
assert.deepEqual([split[0].cues[0].start, split[0].cues[0].end], [6.5, 6.699]);
assert.deepEqual([split[1].cues[0].start, split[1].cues[0].end], [6.699, 6.9]);
assert.match(split[0].srt, /crossing source\n跨頁原文/);
const pageZero = splitBilingualCuesByPage(bilingualCues.slice(0, 1), parsed.pages.slice(0, 2), { timeMode: 'page-zero', layout: 'translated-top' });
assert.match(pageZero[1].srt, /00:00:00,000 --> 00:00:00,201\n跨頁原文\ncrossing source/);
assert.equal(splitBilingualCuesByPage([], [parsed.pages[0]])[0].srt, '', '無 cue 頁不得輸出空白 SRT');
assert.throws(() => splitBilingualCuesByPage([], parsed.pages, { timeMode: 'invalid' }), /時間模式/);

assert.equal(safePageSubtitleFilename('../CON', 1), '01-__CON.srt');
assert.equal(safePageSubtitleFilename('第一/頁:標題', 2), '02-第一_頁_標題.srt');
assert.equal(safePageSubtitleFilename('...', 3), '03-page.srt');
assert.match(safePageSubtitleFilename('🧪 Unicode', 4), /^04-🧪 Unicode\.srt$/u);

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'osf-page-export-'));
const jobRoot = path.join(tempRoot, 'job');
fs.mkdirSync(jobRoot);
try {
  const pageIndex = { ...parsed, sourceVideoSha256: 'a'.repeat(64), importedAt: new Date().toISOString() };
  savePageIndex(jobRoot, pageIndex);
  assert.equal(loadPageIndex(jobRoot).sourceVideoSha256, 'a'.repeat(64));
  assert.throws(() => savePageIndex(jobRoot, { ...pageIndex, sourceVideoSha256: 'b'.repeat(64) }, {
    renameSync(from, to) {
      if (String(from).endsWith('.partial')) throw new Error('injected rename failure');
      fs.renameSync(from, to);
    },
  }), /injected rename failure/);
  assert.equal(loadPageIndex(jobRoot).sourceVideoSha256, 'a'.repeat(64), '索引替換失敗須保留前一份');

  const exportId = createExportId();
  const output = writePageSubtitleExport(jobRoot, {
    exportId,
    files: [{ name: '01-導論.srt', content: split[0].srt }],
    manifest: { completedAt: new Date().toISOString(), timeMode: 'video', pages: [{ number: 1, title: '導論', file: '01-導論.srt', cueCount: 1 }] },
  });
  assert.equal(fs.existsSync(path.join(output.directory, 'manifest.json')), true);
  assert.equal(fs.existsSync(path.join(output.directory, '.owner.json')), false, '完成版目錄不得保留 staging owner marker');
  assert.deepEqual(listCompletedPageSubtitleExports(jobRoot).map((item) => item.exportId), [exportId]);
  assert.equal(fs.readFileSync(resolveCompletedPageSubtitleFile(jobRoot, exportId, '01-導論.srt'), 'utf8'), split[0].srt);
  assert.throws(() => resolveCompletedPageSubtitleFile(jobRoot, exportId, '../manifest.json'), /識別資訊/);

  assert.throws(() => writePageSubtitleExport(jobRoot, {
    exportId: createExportId(),
    files: [{ name: '02-short.srt', content: localPage.srt }],
    manifest: { pages: [] },
  }, {
    writeFileSync(file, content, options) {
      fs.writeFileSync(file, content.slice(0, 8), options);
    },
  }), /寫入校驗失敗/);
  assert.deepEqual(listCompletedPageSubtitleExports(jobRoot).map(item => item.exportId), [exportId]);

  const failedId = createExportId();
  assert.throws(() => writePageSubtitleExport(jobRoot, {
    exportId: failedId,
    files: [{ name: '02-資料.srt', content: 'test' }],
    manifest: { pages: [] },
  }, {
    writeFileSync(filePath, content, options) {
      if (String(filePath).endsWith('.srt')) throw new Error('injected write failure');
      fs.writeFileSync(filePath, content, options);
    },
  }), /injected write failure/);
  assert.equal(fs.existsSync(path.join(jobRoot, 'review-output', 'page-subtitles', '.staging', `${failedId}.partial`)), false);
  assert.equal(listCompletedPageSubtitleExports(jobRoot).length, 1, '失敗匯出不可影響之前完成的版本');

  const staging = path.join(tempRoot, 'jobs', 'sample', 'review-output', 'page-subtitles', '.staging', `${createExportId()}.partial`);
  fs.mkdirSync(staging, { recursive: true });
  fs.writeFileSync(path.join(staging, '.owner.json'), JSON.stringify({ pid: 99999999 }));
  const cleanup = cleanupStalePageSubtitleStaging(path.join(tempRoot, 'jobs'), { isProcessAlive: () => false });
  assert.equal(cleanup.removed, 1);
  assert.equal(fs.existsSync(staging), false);

  const symlinkJobsRoot = path.join(tempRoot, 'symlink-jobs');
  const symlinkOutsideRoot = path.join(tempRoot, 'symlink-outside');
  fs.mkdirSync(symlinkJobsRoot);
  const symlinkCases = [
    { name: 'review-output', link: 'review-output', prefix: '' },
    { name: 'page-subtitles', link: path.join('review-output', 'page-subtitles'), prefix: 'review-output' },
    { name: 'exports', link: path.join('review-output', 'page-subtitles', 'exports'), prefix: path.join('review-output', 'page-subtitles') },
    { name: 'staging', link: path.join('review-output', 'page-subtitles', '.staging'), prefix: path.join('review-output', 'page-subtitles') },
  ];
  try {
    for (const item of symlinkCases) {
      const linkedJobRoot = path.join(symlinkJobsRoot, item.name);
      const outsideRoot = path.join(symlinkOutsideRoot, item.name);
      const outsideReviewOutput = path.join(outsideRoot, 'review-output');
      const outsidePageRoot = path.join(outsideReviewOutput, 'page-subtitles');
      const outsideExports = path.join(outsidePageRoot, 'exports');
      const outsideStaging = path.join(outsidePageRoot, '.staging');
      const outsideExportId = createExportId();
      const outsidePartialId = createExportId();
      const outsideExport = path.join(outsideExports, outsideExportId);
      const outsidePartial = path.join(outsideStaging, `${outsidePartialId}.partial`);
      fs.mkdirSync(linkedJobRoot, { recursive: true });
      fs.mkdirSync(outsideExport, { recursive: true });
      fs.mkdirSync(outsidePartial, { recursive: true });
      fs.writeFileSync(path.join(outsideExport, 'manifest.json'), JSON.stringify({
        status: 'completed', exportId: outsideExportId, completedAt: new Date().toISOString(),
        pages: [{ file: '01-outside.srt', cueCount: 1 }],
      }));
      fs.writeFileSync(path.join(outsideExport, '01-outside.srt'), 'OUTSIDE');
      fs.writeFileSync(path.join(outsidePartial, '.owner.json'), JSON.stringify({ pid: 99999999 }));
      const linkPath = path.join(linkedJobRoot, item.link);
      fs.mkdirSync(path.dirname(linkPath), { recursive: true });
      if (item.prefix) fs.mkdirSync(path.join(linkedJobRoot, item.prefix), { recursive: true });
      const outsideTarget = path.join(outsideRoot, item.link);
      fs.mkdirSync(outsideTarget, { recursive: true });
      fs.symlinkSync(outsideTarget, linkPath, process.platform === 'win32' ? 'junction' : 'dir');

      assert.throws(() => writePageSubtitleExport(linkedJobRoot, {
        exportId: createExportId(), files: [], manifest: { pages: [] },
      }), /不安全|任務資料夾/u, `${item.name} 父層 symlink 不得接受匯出寫入`);

      if (item.name !== 'staging') {
        assert.throws(() => listCompletedPageSubtitleExports(linkedJobRoot), /不安全|任務資料夾/u, `${item.name} 父層 symlink 不得列出外部匯出`);
        assert.throws(() => resolveCompletedPageSubtitleFile(linkedJobRoot, outsideExportId, '01-outside.srt'), /不安全|任務資料夾|找不到/u);
        assert.throws(() => resolveCompletedPageSubtitleExportDirectory(linkedJobRoot, outsideExportId), /不安全|任務資料夾|找不到/u);
      }
      if (item.name === 'review-output') {
        assert.throws(() => loadPageIndex(linkedJobRoot), /不安全|任務資料夾/u, 'review-output symlink 不得讀取外部頁面索引');
      }
      if (['review-output', 'page-subtitles', 'staging'].includes(item.name)) {
        cleanupStalePageSubtitleStaging(symlinkJobsRoot, { isProcessAlive: () => false });
        assert.equal(fs.existsSync(outsidePartial), true, `${item.name} 父層 symlink 不得刪除外部 partial`);
      }
    }
  } catch (error) {
    if (process.platform !== 'win32' || !['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) throw error;
    console.log('FR-028 Windows symlink regressions skipped: directory junction creation is unavailable');
  }
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}

console.log('FR-028 parser、時間軸、雙語切分、檔名、原子保存與失敗清理測試通過');
