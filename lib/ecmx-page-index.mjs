export const MAX_ECMX_CONFIG_BYTES = 1024 * 1024;
export const MAX_ECMX_INDEX_ENTRIES = 5000;

function roundMillis(value) {
  return Math.round(Number(value) * 1000) / 1000;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// ECMX can serialize millisecond offsets and indentation as decimal strings.
function indexNumber(value) {
  if (typeof value !== 'string') return value;
  if (!/^-?[0-9]+$/u.test(value)) return NaN;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : NaN;
}

function normalizePageTitle(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'string') throw new Error('ECMX 分頁標題格式無效');
  const title = value.trim();
  if (title.length > 500) throw new Error('ECMX 分頁標題過長');
  return title || fallback;
}

function parseConfigObject(source) {
  const text = String(source).replace(/^\uFEFF/, '').trim();
  const match = text.match(/^var\s+config\s*=\s*(\{[\s\S]*\})\s*;?\s*$/u);
  if (!match) throw new Error('config.js 格式不支援；目前只接受「var config = JSON 物件」');
  let value;
  try {
    value = JSON.parse(match[1]);
  } catch {
    throw new Error('config.js 內的 JSON 格式無效');
  }
  if (!isPlainObject(value)) throw new Error('config.js 的 config 必須是 JSON 物件');
  return value;
}

export function parseEcmxPageIndex(source, { sourceDuration, sourceVideoName = '' } = {}) {
  if (typeof source !== 'string') throw new Error('config.js 內容必須是 UTF-8 文字');
  if (Buffer.byteLength(source, 'utf8') > MAX_ECMX_CONFIG_BYTES) throw new Error('config.js 超過 1 MiB 大小上限');

  const actualDuration = Number(sourceDuration);
  if (!Number.isFinite(actualDuration) || actualDuration <= 0) throw new Error('無法取得原始影片的有效時長');
  const mediaDuration = roundMillis(actualDuration);
  const config = parseConfigObject(source);
  if (typeof config.title !== 'string' || !config.title.trim() || config.title.length > 1000) {
    throw new Error('config.js 缺少有效的 title');
  }
  const declaredDuration = Number(config.duration);
  if (!Number.isFinite(declaredDuration) || declaredDuration <= 0) throw new Error('config.js 缺少有效的 duration');
  if (!Array.isArray(config.index) || config.index.length === 0 || config.index.length > MAX_ECMX_INDEX_ENTRIES) {
    throw new Error('config.js 的 index 必須包含 1 至 5000 筆索引');
  }

  const timedEntries = [];
  let ignoredNegativeIndexes = 0;
  let previousTime = -Infinity;
  for (let sourceIndex = 0; sourceIndex < config.index.length; sourceIndex += 1) {
    const entry = config.index[sourceIndex];
    if (!isPlainObject(entry)) throw new Error(`ECMX 第 ${sourceIndex + 1} 筆索引格式無效`);
    const milliseconds = indexNumber(entry.time);
    if (!Number.isFinite(milliseconds)) {
      throw new Error(`ECMX 第 ${sourceIndex + 1} 筆索引時間無效`);
    }
    if (milliseconds < 0) {
      ignoredNegativeIndexes += 1;
      continue;
    }
    const time = roundMillis(milliseconds / 1000);
    if (time <= previousTime) throw new Error(`ECMX 第 ${sourceIndex + 1} 筆有效索引時間未嚴格遞增`);
    if (time >= mediaDuration) throw new Error(`ECMX 第 ${sourceIndex + 1} 筆索引超出原始影片時長`);
    const title = normalizePageTitle(entry.title, `第 ${timedEntries.length + 1} 頁`);
    const indent = indexNumber(entry.indent);
    if (indent !== undefined && indent !== null && (typeof indent !== 'number' || !Number.isFinite(indent) || indent < 0 || indent > 1000)) {
      throw new Error(`ECMX 第 ${sourceIndex + 1} 筆縮排值無效`);
    }
    timedEntries.push({ sourceIndex, time, title, ...(indent === undefined || indent === null ? {} : { indent }) });
    previousTime = time;
  }
  if (!timedEntries.length) throw new Error('config.js 沒有可用的非負時間分頁索引');

  const pages = timedEntries.map((entry, index) => ({
    number: index + 1,
    title: entry.title,
    ...(entry.indent === undefined ? {} : { indent: entry.indent }),
    sourceIndex: entry.sourceIndex,
    start: entry.time,
    end: timedEntries[index + 1]?.time ?? mediaDuration,
  }));
  const normalizedDeclaredDuration = roundMillis(declaredDuration);
  const durationDifference = roundMillis(mediaDuration - normalizedDeclaredDuration);
  return {
    version: 1,
    title: config.title.trim(),
    declaredDuration: normalizedDeclaredDuration,
    sourceDuration: mediaDuration,
    durationDifference,
    durationMismatch: Math.abs(durationDifference) > 0.05,
    sourceVideoName: String(sourceVideoName || ''),
    ignoredNegativeIndexes,
    pages,
  };
}
