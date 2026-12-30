import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const EXPORT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

function assertContained(root, target) {
  const relative = path.relative(root, target);
  if (!relative || relative.startsWith(`..${path.sep}`) || relative === '..' || path.isAbsolute(relative)) {
    throw new Error('分頁字幕輸出路徑超出任務資料夾');
  }
}

function resolveDirectory(root, relativePath, createMissing) {
  const canonicalRoot = fs.realpathSync(root);
  const rootStat = fs.lstatSync(canonicalRoot);
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) throw new Error('分頁字幕任務資料夾不安全');
  const target = path.resolve(canonicalRoot, relativePath);
  assertContained(canonicalRoot, target);
  let current = canonicalRoot;
  for (const part of path.relative(canonicalRoot, target).split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    let stat;
    try {
      stat = fs.lstatSync(current);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      if (!createMissing) return null;
      fs.mkdirSync(current);
      stat = fs.lstatSync(current);
    }
    if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error('分頁字幕輸出路徑包含不安全的檔案系統項目');
    assertContained(canonicalRoot, fs.realpathSync(current));
  }
  return target;
}

function ensureDirectory(root, relativePath) {
  return resolveDirectory(root, relativePath, true);
}

function findDirectory(root, relativePath) {
  return resolveDirectory(root, relativePath, false);
}

function assertRegularOrMissing(filePath) {
  try {
    const stat = fs.lstatSync(filePath);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('分頁字幕輸出檔案不是一般檔案');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

export function createExportId() {
  return crypto.randomUUID();
}

export function isExportId(value) {
  return typeof value === 'string' && EXPORT_ID_PATTERN.test(value);
}

export function hashFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const input = fs.createReadStream(filePath);
    input.on('data', (chunk) => hash.update(chunk));
    input.on('error', reject);
    input.on('end', () => resolve(hash.digest('hex')));
  });
}

export function loadPageIndex(jobRoot) {
  const root = fs.realpathSync(jobRoot);
  const reviewOutput = findDirectory(root, 'review-output');
  if (!reviewOutput) return null;
  const filePath = path.join(reviewOutput, 'page-index.json');
  const backupPath = path.join(reviewOutput, '.page-index.backup');
  if (!fs.existsSync(filePath) && fs.existsSync(backupPath)) fs.renameSync(backupPath, filePath);
  else if (fs.existsSync(filePath) && fs.existsSync(backupPath)) fs.rmSync(backupPath, { force: true });
  assertRegularOrMissing(filePath);
  if (!fs.existsSync(filePath)) return null;
  const value = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (value?.version !== 1 || typeof value.sourceVideoSha256 !== 'string' || !Array.isArray(value.pages)) {
    throw new Error('已保存的分頁索引格式無效，請重新匯入 config.js');
  }
  return value;
}

export function savePageIndex(jobRoot, indexRecord, { writeFileSync = fs.writeFileSync, renameSync = fs.renameSync } = {}) {
  const root = fs.realpathSync(jobRoot);
  const reviewOutput = ensureDirectory(root, 'review-output');
  const target = path.join(reviewOutput, 'page-index.json');
  assertRegularOrMissing(target);
  const partial = path.join(reviewOutput, `.page-index-${crypto.randomUUID()}.partial`);
  const backup = path.join(reviewOutput, '.page-index.backup');
  const payload = `${JSON.stringify(indexRecord, null, 2)}\n`;
  let backupCreated = false;
  try {
    writeFileSync(partial, payload, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    if (fs.existsSync(target)) {
      if (fs.existsSync(backup)) throw new Error('分頁索引復原檔已存在');
      renameSync(target, backup);
      backupCreated = true;
    }
    try {
      renameSync(partial, target);
    } catch (error) {
      if (backupCreated) {
        try { renameSync(backup, target); backupCreated = false; } catch {}
      }
      throw error;
    }
    if (backupCreated) fs.rmSync(backup, { force: true });
  } catch (error) {
    try { fs.rmSync(partial, { force: true }); } catch {}
    throw error;
  }
  return target;
}

export function writePageSubtitleExport(jobRoot, { exportId = createExportId(), files, manifest }, {
  writeFileSync = fs.writeFileSync,
  renameSync = fs.renameSync,
} = {}) {
  if (!isExportId(exportId)) throw new Error('分頁字幕匯出 ID 無效');
  if (!Array.isArray(files) || !manifest || typeof manifest !== 'object') throw new Error('分頁字幕匯出資料無效');
  const root = fs.realpathSync(jobRoot);
  const pageRoot = ensureDirectory(root, path.join('review-output', 'page-subtitles'));
  const stagingRoot = ensureDirectory(root, path.join('review-output', 'page-subtitles', '.staging'));
  const exportsRoot = ensureDirectory(root, path.join('review-output', 'page-subtitles', 'exports'));
  const partial = path.join(stagingRoot, `${exportId}.partial`);
  const completed = path.join(exportsRoot, exportId);
  assertContained(pageRoot, partial);
  assertContained(pageRoot, completed);
  let partialCreated = false;
  try {
    fs.mkdirSync(partial, { mode: 0o700 });
    partialCreated = true;
    fs.writeFileSync(path.join(partial, '.owner.json'), `${JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() })}\n`, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    for (const file of files) {
      if (typeof file?.name !== 'string' || path.basename(file.name) !== file.name || !/^\d{2,}-.+\.srt$/u.test(file.name) || /[\\/\u0000-\u001f\u007f<>:"|?*]/u.test(file.name)) {
        throw new Error('分頁字幕檔名無效');
      }
      const destination = path.join(partial, file.name);
      writeFileSync(destination, file.content, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
      if (fs.readFileSync(destination, 'utf8') !== file.content) throw new Error('分頁字幕寫入校驗失敗');
    }
    writeFileSync(path.join(partial, 'manifest.json'), `${JSON.stringify({ ...manifest, exportId, status: 'completed' }, null, 2)}\n`, {
      encoding: 'utf8', flag: 'wx', mode: 0o600,
    });
    if (fs.existsSync(completed)) throw new Error('分頁字幕匯出目錄已存在');
    renameSync(partial, completed);
    try { fs.rmSync(path.join(completed, '.owner.json'), { force: true }); } catch {}
  } catch (error) {
    if (partialCreated) {
      try { fs.rmSync(partial, { recursive: true, force: true }); } catch {}
    }
    throw error;
  }
  return { exportId, directory: completed };
}

export function listCompletedPageSubtitleExports(jobRoot) {
  const root = fs.realpathSync(jobRoot);
  const exportsRoot = findDirectory(root, path.join('review-output', 'page-subtitles', 'exports'));
  if (!exportsRoot) return [];
  return fs.readdirSync(exportsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && isExportId(entry.name))
    .map((entry) => {
      const directory = findDirectory(root, path.join('review-output', 'page-subtitles', 'exports', entry.name));
      if (!directory) return null;
      const manifestPath = path.join(directory, 'manifest.json');
      try {
        if (fs.lstatSync(directory).isSymbolicLink()) return null;
        assertRegularOrMissing(manifestPath);
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        if (manifest?.status !== 'completed' || manifest.exportId !== entry.name || !Array.isArray(manifest.pages)) return null;
        const ownerPath = path.join(directory, '.owner.json');
        if (fs.existsSync(ownerPath)) fs.rmSync(ownerPath, { force: true });
        const files = manifest.pages.flatMap((page) => {
          if (!page?.file) return [];
          const name = String(page.file);
          if (path.basename(name) !== name || !name.endsWith('.srt')) return [];
          const filePath = path.join(directory, name);
          assertRegularOrMissing(filePath);
          return fs.existsSync(filePath) ? [{ name, cueCount: Number(page.cueCount) || 0 }] : [];
        });
        return {
          exportId: entry.name,
          completedAt: String(manifest.completedAt || ''),
          timeMode: manifest.timeMode,
          pageCount: manifest.pages.length,
          files,
        };
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => a.completedAt.localeCompare(b.completedAt));
}

export function resolveCompletedPageSubtitleFile(jobRoot, exportId, filename) {
  if (!isExportId(exportId) || typeof filename !== 'string' || path.basename(filename) !== filename || !filename.endsWith('.srt')) {
    throw new Error('分頁字幕檔案識別資訊無效');
  }
  const root = fs.realpathSync(jobRoot);
  const exportDir = findDirectory(root, path.join('review-output', 'page-subtitles', 'exports', exportId));
  if (!exportDir) throw new Error('找不到已完成的分頁字幕匯出');
  const manifestPath = path.join(exportDir, 'manifest.json');
  assertRegularOrMissing(manifestPath);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (manifest?.status !== 'completed' || manifest.exportId !== exportId || !Array.isArray(manifest.pages)) {
    throw new Error('找不到已完成的分頁字幕匯出');
  }
  if (!manifest.pages.some((page) => page?.file === filename)) throw new Error('找不到指定的分頁字幕檔案');
  const filePath = path.join(exportDir, filename);
  assertRegularOrMissing(filePath);
  if (!fs.existsSync(filePath)) throw new Error('分頁字幕檔案不存在');
  return filePath;
}

export function resolveCompletedPageSubtitleExportDirectory(jobRoot, exportId) {
  if (!isExportId(exportId)) throw new Error('分頁字幕匯出識別碼無效');
  const root = fs.realpathSync(jobRoot);
  const directory = findDirectory(root, path.join('review-output', 'page-subtitles', 'exports', exportId));
  if (!directory) throw new Error('找不到已完成的分頁字幕匯出');
  const manifestPath = path.join(directory, 'manifest.json');
  assertRegularOrMissing(manifestPath);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (manifest?.status !== 'completed' || manifest.exportId !== exportId) throw new Error('找不到已完成的分頁字幕匯出');
  return directory;
}

export function cleanupStalePageSubtitleStaging(jobsRoot, { isProcessAlive = (pid) => {
  try { process.kill(pid, 0); return true; } catch (error) { return error.code !== 'ESRCH'; }
} } = {}) {
  if (!fs.existsSync(jobsRoot)) return { removed: 0, retained: 0 };
  const canonicalJobsRoot = fs.realpathSync(jobsRoot);
  let removed = 0;
  let retained = 0;
  for (const jobEntry of fs.readdirSync(canonicalJobsRoot, { withFileTypes: true })) {
    if (!jobEntry.isDirectory()) continue;
    const jobRoot = path.join(canonicalJobsRoot, jobEntry.name);
    let stagingRoot;
    try {
      stagingRoot = findDirectory(jobRoot, path.join('review-output', 'page-subtitles', '.staging'));
    } catch { continue; }
    if (!stagingRoot) continue;
    for (const entry of fs.readdirSync(stagingRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || !entry.name.endsWith('.partial')) continue;
      try {
        const partial = findDirectory(jobRoot, path.join('review-output', 'page-subtitles', '.staging', entry.name));
        if (!partial) continue;
        const ownerPath = path.join(partial, '.owner.json');
        const owner = JSON.parse(fs.readFileSync(ownerPath, 'utf8'));
        if (!Number.isInteger(owner.pid) || isProcessAlive(owner.pid)) {
          retained += 1;
          continue;
        }
        fs.rmSync(partial, { recursive: true, force: true });
        removed += 1;
      } catch {
        retained += 1;
      }
    }
  }
  return { removed, retained };
}
