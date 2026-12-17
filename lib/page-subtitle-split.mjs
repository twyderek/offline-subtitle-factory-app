import { normalizeBilingualCues, serializeSrt, formatSrtTime } from '../public/bilingual-subtitles.mjs';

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

  const cueMatches = normalized.map((cue) => {
    if (cue.start < 0) throw new Error(`字幕第 ${cue.id} 段起始時間不可小於 0`);
    return validatedPages.flatMap((page, pageIndex) => {
      const start = Math.max(cue.start, page.start);
      const end = Math.min(cue.end, page.end);
      return end > start ? [{ pageIndex, start: roundMillis(start), end: roundMillis(end) }] : [];
    });
  });

  return validatedPages.map((page, pageIndex) => {
    const pageCues = [];
    let crossPageCueCount = 0;
    normalized.forEach((cue, cueIndex) => {
      const matches = cueMatches[cueIndex];
      const match = matches.find((item) => item.pageIndex === pageIndex);
      if (!match) return;
      let start = match.start;
      let end = match.end;
      if (timeMode === 'page-zero') {
        start -= page.start;
        end -= page.start;
      }
      pageCues.push({
        ...cue,
        start: roundMillis(start),
        end: roundMillis(end),
        startRaw: formatSrtTime(start),
        endRaw: formatSrtTime(end),
      });
      if (matches.length > 1) crossPageCueCount += 1;
    });
    return {
      page,
      cues: pageCues,
      cueCount: pageCues.length,
      crossPageCueCount,
      srt: pageCues.length ? serializeSrt(pageCues, layout, true) : '',
    };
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
