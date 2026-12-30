import { parseSrtBilingual, normalizeBilingualCues, serializeSrt, formatSrtTime } from '../public/bilingual-subtitles.mjs';

function roundMillis(value) {
  return Math.round(Number(value) * 1000) / 1000;
}

export function mapPageRangesToCurrentTimeline(pages, trimPlan = null) {
  if (!Array.isArray(pages)) throw new Error('分頁索引格式無效');
  let trimIn = 0;
  let trimOut = Infinity;
  if (trimPlan?.appliedAt) {
    trimIn = Number(trimPlan.in);
    trimOut = Number(trimPlan.out);
    if (!Number.isFinite(trimIn) || !Number.isFinite(trimOut) || trimIn < 0 || trimOut <= trimIn) {
      throw new Error('修剪時間範圍無效，無法對應分頁');
    }
  }
  return pages.flatMap((page, index) => {
    const sourceStart = Number(page.start);
    const sourceEnd = Number(page.end);
    if (!Number.isFinite(sourceStart) || !Number.isFinite(sourceEnd) || sourceStart < 0 || sourceEnd <= sourceStart) {
      throw new Error(`第 ${index + 1} 頁的時間範圍無效`);
    }
    const intersectStart = Math.max(sourceStart, trimIn);
    const intersectEnd = Math.min(sourceEnd, trimOut);
    if (intersectEnd <= intersectStart) return [];
    return [{
      ...page,
      sourceStart: roundMillis(intersectStart),
      sourceEnd: roundMillis(intersectEnd),
      start: roundMillis(intersectStart - trimIn),
      end: roundMillis(intersectEnd - trimIn),
    }];
  });
}

export function mapBilingualCuesToTrim(cues, trimPlan) {
  const normalized = normalizeBilingualCues(cues);
  if (!trimPlan?.appliedAt) return normalized;
  const start = Number(trimPlan.in);
  const end = Number(trimPlan.out);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) throw new Error('修剪時間範圍無效，無法對應字幕');
  return normalized.flatMap((cue) => {
    const clippedStart = Math.max(cue.start, start);
    const clippedEnd = Math.min(cue.end, end);
    if (clippedEnd - clippedStart < 0.1) return [];
    const outputStart = roundMillis(clippedStart - start);
    const outputEnd = roundMillis(clippedEnd - start);
    return [{
      ...cue,
      start: outputStart,
      end: outputEnd,
      startRaw: formatSrtTime(outputStart),
      endRaw: formatSrtTime(outputEnd),
      originalStartRaw: formatSrtTime(outputStart),
      originalEndRaw: formatSrtTime(outputEnd),
    }];
  });
}

export function mapBilingualCuesFromTrim(cues, trimPlan) {
  const normalized = normalizeBilingualCues(cues);
  if (!trimPlan?.appliedAt) return normalized;
  const offset = Number(trimPlan.in);
  if (!Number.isFinite(offset) || offset < 0) throw new Error('修剪時間範圍無效，無法還原字幕時間');
  return normalized.map((cue) => {
    const start = roundMillis(cue.start + offset);
    const end = roundMillis(cue.end + offset);
    return {
      ...cue,
      start,
      end,
      startRaw: formatSrtTime(start),
      endRaw: formatSrtTime(end),
      originalStartRaw: formatSrtTime(start),
      originalEndRaw: formatSrtTime(end),
    };
  });
}

export function splitBilingualCuesByPage(cues, pages, { timeMode = 'page-zero', layout = 'source-top' } = {}) {
  if (!['video', 'page-zero'].includes(timeMode)) throw new Error('不支援的分頁字幕時間模式');
  const normalized = normalizeBilingualCues(cues);
  if (!Array.isArray(pages)) throw new Error('分頁清單格式無效');
  const validatedPages = pages.map((page, index) => {
    const start = Number(page.start);
    const end = Number(page.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) {
      throw new Error(`第 ${index + 1} 頁的校閱時間範圍無效`);
    }
    return { ...page, start: roundMillis(start), end: roundMillis(end), number: Number(page.number) || index + 1 };
  });

  const results = validatedPages.map((page, index) => {
    if (page.end <= page.start || page.start < validatedPages[index - 1]?.end) {
      throw new Error(`第 ${page.number} 頁時間重疊、順序或長度無效`);
    }
    return { page, cues: [], crossPageCueCount: 0, firstStart: null, lastEnd: null };
  });

  for (const cue of normalized) {
    if (cue.start < 0) throw new Error(`字幕第 ${cue.id} 段起始時間不可小於 0`);
    const from = roundMillis(cue.start);
    const to = roundMillis(cue.end);
    if (to <= from) throw new Error(`字幕第 ${cue.id} 段時間不足一毫秒`);
    // Half-open ranges exclude cues touching only the page boundary.
    let low = 0;
    let high = results.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (results[mid].page.end <= from) low = mid + 1;
      else high = mid;
    }
    const crosses = low + 1 < results.length && results[low + 1].page.start < to;
    for (let i = low; i < results.length && results[i].page.start < to; i++) {
      const result = results[i];
      const { page } = result;
      const left = Math.max(from, page.start);
      const right = Math.min(to, page.end);
      result.firstStart = Math.min(result.firstStart ?? left, left);
      result.lastEnd = Math.max(result.lastEnd ?? right, right);
      const offset = timeMode === 'page-zero' ? page.start : 0;
      const start = roundMillis(left - offset);
      const end = roundMillis(right - offset);
      result.cues.push({ ...cue, start, end, startRaw: formatSrtTime(start), endRaw: formatSrtTime(end) });
      if (crosses) result.crossPageCueCount++;
    }
  }

  return results.map((result) => {
    const { page, cues } = result;
    const srt = cues.length ? serializeSrt(cues, layout, true) : '';
    const lower = timeMode === 'page-zero' ? 0 : page.start;
    // SRT parsing adds seconds and fractions separately. Compare integer milliseconds.
    const ms = value => Math.round(value * 1000);
    const upperMs = ms(lower) + ms(page.end) - ms(page.start);
    const parsed = parseSrtBilingual(srt);
    if (parsed.length !== cues.length || parsed.some(({ start, end }, i) =>
      ms(start) < ms(lower) || ms(end) > upperMs || ms(start) !== ms(cues[i].start) || ms(end) !== ms(cues[i].end))) {
      throw new Error(`第 ${page.number} 頁 SRT 時間碼校驗失敗`);
    }
    return { ...result, cueCount: cues.length, srt };
  });
}

export function safePageSubtitleFilename(title, pageNumber) {
  const sequence = Math.max(1, Math.floor(Number(pageNumber) || 1));
  const prefix = String(sequence).padStart(2, '0');
  let slug = String(title || '').normalize('NFC')
    .replace(/[\\/\u0000-\u001f\u007f<>:"|?*]/gu, '_')
    .replace(/\.{2,}/gu, '_')
    .replace(/^\.+|\.+$/gu, '')
    .replace(/[. ]+$/gu, '')
    .trim()
    .slice(0, 80);
  if (!slug || /^_+$/u.test(slug) || /^\.{1,2}$/u.test(slug)) slug = 'page';
  const reserved = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/iu;
  if (reserved.test(slug)) slug = `_${slug}`;
  return `${prefix}-${slug}.srt`;
}
