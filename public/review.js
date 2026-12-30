import { isLoopbackAiUrl, providerProfileSnapshot, runProviderConnectionTest } from './ai-provider-settings.mjs';
import { normalizeBilingualCues, parseSrtBilingual, renderCueText, serializeSrt, serializeVtt } from './bilingual-subtitles.mjs';
import { assessSubtitleCue, filterQualityCues } from './subtitle-quality.mjs';
import { selectAiCues } from './ai-scope.mjs';
import { invalidAiApiResponseError, isNetworkFetchFailure, normalizeAiFetchError } from './ai-fetch.mjs';
import { fetchAiStatusWithRetry } from './ai-status-recovery.mjs';

// API base URL — Web/Electron 都使用目前頁面的本機伺服器
const API_BASE = window.location.origin.startsWith('http')
  ? window.location.origin
  : 'http://127.0.0.1:8790';
const ASS_PLAY_RES_Y = 1080;
const API_TOKEN = new URLSearchParams(window.location.search).get('token') || '';
const AI_TOOLBAR_COLLAPSED_KEY = 'offline-subtitle-factory.ai-toolbar-collapsed';
const nativeFetch = window.fetch.bind(window);
window.fetch = (input, init = {}) => {
  const requestUrl = new URL(typeof input === 'string' ? input : input.url, window.location.href);
  if (!API_TOKEN || requestUrl.origin !== API_BASE || !requestUrl.pathname.startsWith('/api/')) {
    return nativeFetch(input, init);
  }
  const headers = new Headers(input instanceof Request ? input.headers : undefined);
  new Headers(init.headers || {}).forEach((value, key) => headers.set(key, value));
  headers.set('X-Offline-Subtitle-Token', API_TOKEN);
  return nativeFetch(input, { ...init, headers });
};

function appUrl(pathname) {
  const url = new URL(pathname, `${API_BASE}/`);
  if (API_TOKEN) url.searchParams.set('token', API_TOKEN);
  return url.toString();
}

const jobId = location.pathname.split('/').filter(Boolean).at(-1);

const state = {
  cues: [],
  activeIndex: -1,
  changed: new Set(),
  search: '',
  loopActive: false,
  videoFileName: '',
  subtitleFileName: '',
  ruleFile: null,
  dirty: false,
  saveInFlight: false,
  autosaveTimer: null,
  followCue: true,
  changeVersion: 0,
  searchTimer: null,
  waveformPeaks: [],
  waveformDuration: 0,
  aiSuggestions: new Map(),
  aiPolling: false,
  aiPollingGeneration: 0,
  selectedCueIds: new Set(),
  aiProjectSettings: { glossary: [], prompts: {} },
  aiSessionId: '',
  aiProviderProfileSnapshot: null,
  bilingualLayout: 'source-top',
  showBilingual: true,
  qualityFilter: 'all',
  pageIndex: null,
  pageIndexPreviewId: '',
  pageIndexPreview: null,
  pageSubtitlePreview: null,
  pageSubtitleTimeMode: 'page-zero',
  pageSubtitleModalMode: '',
  pageSubtitleExportId: '',
  pageSubtitlePreviousFocus: null,
};

const ids = [
  'reviewVideo', 'reviewStatus', 'cueList', 'currentText', 'currentMeta', 'currentRuleState',
  'cueCount', 'changedCount', 'warningCount', 'clock', 'burnCaption', 'burnOverlay',
  'proofreadPanel', 'burnPanel', 'stageProofread', 'stageBurn', 'cueSearch', 'commandBox',
  'timeAdjustSeconds', 'shortenAllCues', 'extendAllCues', 'followCue', 'qualityFilter',
  'reviewTimeline', 'timelineRuler', 'reviewWaveform', 'waveformStatus', 'timelinePlayhead',
];
const el = Object.fromEntries(ids.map((id) => [id, document.getElementById(id)]));
const settingIds = ['fontFamily', 'fontSize', 'fontColor', 'outlineColor', 'outlineWidth', 'subtitlePosition', 'marginV', 'bold'];
const aiSettingIds = ['aiEnabled', 'aiProvider', 'aiBaseUrl', 'aiModel', 'aiDeployment', 'aiApiVersion', 'aiBatchSize', 'aiApiKey', 'aiLanguage', 'aiCustomLanguage', 'aiTimeoutSeconds', 'aiMaxRetries', 'aiRetryBaseMs', 'aiInstructions'];
const VALID_AI_PROVIDERS = ['openai', 'openai-compatible', 'azure', 'groq', 'gemini', 'anthropic', 'ollama', 'lm-studio'];

document.getElementById('reviewVideoFile').addEventListener('change', handleVideoFile);
document.getElementById('reviewSrtFile').addEventListener('change', handleSrtFile);
document.getElementById('reviewRuleFile').addEventListener('change', handleRuleFile);
document.getElementById('qualityFilter').addEventListener('change', (event) => { state.qualityFilter = event.target.value; renderCueList(); updateStats(); });
document.getElementById('loadProjectPreset').addEventListener('click', loadProjectPreset);
document.getElementById('openTrim').addEventListener('click', () => {
  location.href = appUrl(`/trim/${encodeURIComponent(jobId)}`);
});
document.getElementById('applyRules').addEventListener('click', applyRulesToAll);
document.getElementById('openAiSettings').addEventListener('click', openAiSettings);
document.getElementById('closeAiSettings').addEventListener('click', closeAiSettings);
document.getElementById('saveAiSettings').addEventListener('click', saveAiSettings);
document.getElementById('testAiConnection').addEventListener('click', testAiConnection);
document.getElementById('discoverLocalAi').addEventListener('click', discoverLocalAi);
document.getElementById('loadAiModels').addEventListener('click', loadAiModels);
document.getElementById('inspectAiModel').addEventListener('click', inspectAiModel);
document.getElementById('runAiOptimize').addEventListener('click', runAiOptimize);
document.getElementById('toggleAiToolbar').addEventListener('click', () => {
  setAiToolbarCollapsed(!document.getElementById('aiToolbar').classList.contains('collapsed'));
});
document.getElementById('resumeAiOptimize').addEventListener('click', resumeAiOptimize);
document.getElementById('cancelAiOptimize').addEventListener('click', cancelAiOptimize);
document.getElementById('acceptAllAiSuggestions').addEventListener('click', acceptAllAiSuggestions);
document.getElementById('rejectAllAiSuggestions').addEventListener('click', rejectAllAiSuggestions);
document.getElementById('clearAiKey').addEventListener('click', clearAiKey);
document.getElementById('exportAiGlossary').addEventListener('click', exportAiGlossary);
document.getElementById('importAiGlossary').addEventListener('click', importAiGlossary);
document.getElementById('aiPromptMode').addEventListener('change', (event) => {
  const mode = event.target.value || 'proofread';
  document.querySelectorAll('.ai-mode').forEach((item) => item.classList.toggle('active', item.dataset.aiMode === mode));
  showAiPromptTemplate();
});
document.getElementById('aiProvider').addEventListener('change', loadAiProviderProfile);
document.getElementById('aiBaseUrl').addEventListener('input', updateAiPrivacyStatus);
document.getElementById('aiLanguage').addEventListener('change', updateAiLanguageControls);
document.getElementById('aiScope').addEventListener('change', updateAiScopeEstimate);
document.getElementById('undoAiSession').addEventListener('click', () => applyAiSessionDirection('undo'));
document.getElementById('redoAiSession').addEventListener('click', () => applyAiSessionDirection('redo'));
document.getElementById('aiSettingsModal').addEventListener('click', (event) => {
  if (event.target.id === 'aiSettingsModal') closeAiSettings();
});
document.querySelectorAll('.ai-mode').forEach((button) => button.addEventListener('click', () => {
  document.querySelectorAll('.ai-mode').forEach((item) => item.classList.toggle('active', item === button));
  document.getElementById('aiPromptMode').value = button.dataset.aiMode || 'proofread';
  showAiPromptTemplate();
}));
document.getElementById('downloadSrt').addEventListener('click', downloadSrt);
document.getElementById('downloadVtt').addEventListener('click', downloadVtt);
document.getElementById('downloadAss').addEventListener('click', downloadAss);
document.getElementById('saveSrt').addEventListener('click', saveSrt);
document.getElementById('loadEcmxPageIndex').addEventListener('click', () => document.getElementById('ecmxPageIndexFile').click());
document.getElementById('ecmxPageIndexFile').addEventListener('change', handleEcmxPageIndexFile);
document.getElementById('exportPageSubtitles').addEventListener('click', openPageSubtitleExportPreview);
document.getElementById('pageSubtitleModal').addEventListener('click', (event) => {
  if (event.target.id === 'pageSubtitleModal') closePageSubtitleModal();
});
document.getElementById('closePageSubtitleModal').addEventListener('click', closePageSubtitleModal);
document.getElementById('cancelPageSubtitle').addEventListener('click', closePageSubtitleModal);
document.getElementById('confirmPageIndexImport').addEventListener('click', confirmEcmxPageIndexImport);
document.getElementById('confirmPageSubtitleExport').addEventListener('click', confirmPageSubtitleExport);
document.getElementById('openPageSubtitleFolder').addEventListener('click', openPageSubtitleExportFolder);
document.getElementById('pageSubtitleModalBody').addEventListener('change', handlePageSubtitleModalChange);
document.getElementById('pageSubtitleModalBody').addEventListener('click', handlePageSubtitleModalClick);
document.getElementById('bilingualLayout').addEventListener('change', (event) => {
  state.bilingualLayout = event.target.value;
  renderCueList();
  updateActiveCue(true);
  updateBurnPreview();
  markReviewDirty();
});
document.getElementById('showBilingual').addEventListener('change', (event) => {
  state.showBilingual = event.target.checked;
  renderCueList();
  updateActiveCue(true);
});
document.getElementById('saveReviewPackage').addEventListener('click', saveReviewPackage);
document.getElementById('burnExport').addEventListener('click', burnExport);
document.getElementById('back5').addEventListener('click', () => el.reviewVideo.currentTime = Math.max(0, el.reviewVideo.currentTime - 5));
document.getElementById('forward5').addEventListener('click', () => el.reviewVideo.currentTime = Math.min(el.reviewVideo.duration || Infinity, el.reviewVideo.currentTime + 5));
document.getElementById('playPause').addEventListener('click', () => el.reviewVideo.paused ? el.reviewVideo.play() : el.reviewVideo.pause());
document.getElementById('loopCue').addEventListener('click', () => {
  state.loopActive = !state.loopActive;
  document.getElementById('loopCue').classList.toggle('primary', state.loopActive);
});
el.stageProofread.addEventListener('click', () => setStage('proofread'));
el.stageBurn.addEventListener('click', () => setStage('burn'));
el.cueSearch.addEventListener('input', (event) => {
  state.search = event.target.value.trim();
  clearTimeout(state.searchTimer);
  state.searchTimer = setTimeout(renderCueList, 120);
  updateAiScopeEstimate();
});
el.shortenAllCues.addEventListener('click', () => adjustAllCueDurations(-getTimeAdjustSeconds()));
el.extendAllCues.addEventListener('click', () => adjustAllCueDurations(getTimeAdjustSeconds()));
el.followCue.addEventListener('click', () => setFollowCue(!state.followCue, true));
settingIds.forEach((id) => document.getElementById(id).addEventListener('input', updateBurnPreview));

setAiToolbarCollapsed(localStorage.getItem(AI_TOOLBAR_COLLAPSED_KEY) !== 'false', false);

function setAiToolbarCollapsed(collapsed, persist = true) {
  const toolbar = document.getElementById('aiToolbar');
  const toggle = document.getElementById('toggleAiToolbar');
  toolbar.classList.toggle('collapsed', collapsed);
  toggle.setAttribute('aria-expanded', String(!collapsed));
  toggle.querySelector('.review-ai-toggle-label').textContent = collapsed ? '展開 AI 優化' : '收合 AI 優化';
  if (persist) localStorage.setItem(AI_TOOLBAR_COLLAPSED_KEY, String(collapsed));
}

el.cueList.addEventListener('wheel', () => setFollowCue(false), { passive: true });
el.cueList.addEventListener('pointerdown', (event) => {
  if (event.target.closest('textarea, input')) setFollowCue(false);
});
el.cueList.addEventListener('click', handleCueListClick);
el.cueList.addEventListener('input', handleCueListInput);
el.cueList.addEventListener('change', handleCueListChange);
window.addEventListener('keydown', handleReviewShortcut);
window.addEventListener('beforeunload', (event) => {
  if (!state.dirty && !state.saveInFlight) return;
  event.preventDefault();
  event.returnValue = '';
});

el.reviewVideo.addEventListener('timeupdate', () => {
  updateActiveCue();
  el.clock.textContent = formatClock(el.reviewVideo.currentTime);
  updateTimelinePlayhead();
  if (state.loopActive && state.activeIndex >= 0) {
    const cue = state.cues[state.activeIndex];
    if (el.reviewVideo.currentTime > cue.end) el.reviewVideo.currentTime = cue.start;
  }
});
el.reviewVideo.addEventListener('loadedmetadata', () => {
  updateTimelineRuler(el.reviewVideo.duration);
  drawWaveform();
  updateTimelinePlayhead();
  updateBurnPreview();
});
el.reviewTimeline?.addEventListener('click', (event) => {
  if (!Number.isFinite(el.reviewVideo.duration) || el.reviewVideo.duration <= 0) return;
  const rect = el.reviewTimeline.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  el.reviewVideo.currentTime = ratio * el.reviewVideo.duration;
});
if (el.reviewTimeline && 'ResizeObserver' in window) {
  new ResizeObserver(() => drawWaveform()).observe(el.reviewTimeline);
}
if (el.reviewVideo?.parentElement && 'ResizeObserver' in window) {
  new ResizeObserver(() => updateBurnPreview()).observe(el.reviewVideo.parentElement);
}

loadProjectPreset();
updateBurnPreview();
applyInitialStage();
loadAiSettings();
loadAiProjectSettings();

function openAiSettings() {
  const modal = document.getElementById('aiSettingsModal');
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
}

function closeAiSettings() {
  const modal = document.getElementById('aiSettingsModal');
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
}

function setAiSettingsStatus(message) {
  document.getElementById('aiSettingsStatus').textContent = message;
}

function updateAiLanguageControls() {
  const custom = document.getElementById('aiLanguage').value === 'custom';
  document.getElementById('aiCustomLanguageField').hidden = !custom;
  if (custom) document.getElementById('aiCustomLanguage').focus();
}

function setAiLanguage(language = 'zh-TW') {
  const select = document.getElementById('aiLanguage');
  const supported = [...select.options].some((option) => option.value === language && option.value !== 'custom');
  select.value = supported ? language : 'custom';
  document.getElementById('aiCustomLanguage').value = supported ? '' : language;
  updateAiLanguageControls();
}

function getAiLanguage() {
  const select = document.getElementById('aiLanguage');
  return select.value === 'custom' ? document.getElementById('aiCustomLanguage').value.trim() : select.value;
}

function applyAiSettings(settings) {
  document.getElementById('aiEnabled').checked = Boolean(settings.enabled);
  document.getElementById('aiProvider').value = settings.provider || 'openai-compatible';
  document.getElementById('aiBaseUrl').value = settings.baseUrl || '';
  document.getElementById('aiModel').value = settings.model || '';
  document.getElementById('aiDeployment').value = settings.deployment || '';
  document.getElementById('aiApiVersion').value = settings.apiVersion || '2024-12-01-preview';
  const azure = settings.provider === 'azure';
  document.getElementById('aiDeployment').disabled = !azure;
  document.getElementById('aiApiVersion').disabled = !azure;
  document.getElementById('aiBatchSize').value = settings.batchSize || (['ollama', 'lm-studio'].includes(settings.provider) ? 8 : 30);
  document.getElementById('aiApiKey').value = '';
  document.getElementById('aiApiKey').dataset.hasKey = settings.hasApiKey ? 'true' : 'false';
  document.getElementById('aiApiKey').placeholder = settings.hasApiKey ? '已安全保存；留空表示沿用' : (settings.requiresApiKey === false ? '本機 loopback 端點可留空' : '請輸入 API Key');
  setAiLanguage(settings.language || 'zh-TW');
  document.getElementById('aiTimeoutSeconds').value = settings.timeoutSeconds || 60;
  document.getElementById('aiMaxRetries').value = settings.maxRetries ?? 3;
  document.getElementById('aiRetryBaseMs').value = settings.retryBaseMs || 1000;
  document.getElementById('aiInstructions').value = settings.instructions || '';
  document.getElementById('aiConsent').checked = Boolean(settings.consentGrantedAt);
  const badge = document.getElementById('aiConnectionBadge');
  const ready = Boolean(settings.enabled && settings.model && (settings.hasApiKey || settings.requiresApiKey === false));
  badge.textContent = ready ? 'AI 已設定' : '尚未設定';
  badge.classList.toggle('offline', !ready);
  state.aiProviderProfileSnapshot = providerProfileSnapshot(settings);
  updateAiPrivacyStatus();
}

function updateAiPrivacyStatus() {
  const baseUrl = document.getElementById('aiBaseUrl').value.trim();
  const local = isLoopbackAiUrl(baseUrl);
  const status = document.getElementById('aiPrivacyStatus');
  status.textContent = local
    ? '本機模式：字幕只送往此電腦的 loopback 服務；不需要雲端同意或 API Key。'
    : '雲端／遠端模式：字幕文字會離開此電腦，必須保存 API Key 並確認資料傳送同意。';
  document.getElementById('aiConsent').disabled = local;
  document.getElementById('clearAiKey').disabled = local && document.getElementById('aiApiKey').dataset.hasKey !== 'true';
}

async function loadAiSettings() {
  try {
    const response = await fetch(`${API_BASE}/api/ai/settings`, { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || `HTTP ${response.status}`);
    applyAiSettings(result.settings);
    setAiSettingsStatus('設定已載入');
  } catch (error) {
    setAiSettingsStatus(`載入失敗：${error.message}`);
  }
}

function collectAiSettings() {
  return {
    enabled: document.getElementById('aiEnabled').checked,
    provider: document.getElementById('aiProvider').value,
    baseUrl: document.getElementById('aiBaseUrl').value.trim(),
    model: document.getElementById('aiModel').value.trim(),
    deployment: document.getElementById('aiDeployment').value.trim(),
    apiVersion: document.getElementById('aiApiVersion').value.trim(),
    batchSize: Number(document.getElementById('aiBatchSize').value),
    apiKey: document.getElementById('aiApiKey').value.trim(),
    language: getAiLanguage(),
    timeoutSeconds: Number(document.getElementById('aiTimeoutSeconds').value),
    maxRetries: Number(document.getElementById('aiMaxRetries').value),
    retryBaseMs: Number(document.getElementById('aiRetryBaseMs').value),
    instructions: document.getElementById('aiInstructions').value.trim(),
    consentGrantedAt: document.getElementById('aiConsent').checked ? new Date().toISOString() : '',
  };
}

async function saveAiSettings() {
  const button = document.getElementById('saveAiSettings');
  button.disabled = true;
  setAiSettingsStatus('正在儲存…');
  try {
    const settings = collectAiSettings();
    if (settings.enabled && !settings.consentGrantedAt && !isLoopbackAiUrl(settings.baseUrl)) throw new Error('請先勾選雲端資料傳送同意');
    if (settings.apiKey && window.electronAPI?.saveAiKey) {
      await window.electronAPI.saveAiKey(settings.provider, settings.apiKey);
      const runtimeResponse = await fetch(`${API_BASE}/api/ai/runtime-key`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider: settings.provider, apiKey: settings.apiKey }) });
      if (!runtimeResponse.ok) throw new Error('安全金鑰已保存，但本次執行階段載入失敗');
      settings.apiKey = '';
    }
    await saveAiProjectSettings();
    const response = await fetch(`${API_BASE}/api/ai/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || `HTTP ${response.status}`);
    applyAiSettings(result.settings);
    setAiSettingsStatus('設定已儲存；API Key 不會回傳到畫面');
  } catch (error) {
    setAiSettingsStatus(`儲存失敗：${error.message}`);
  } finally {
    button.disabled = false;
  }
}

async function clearAiKey() {
  const provider = document.getElementById('aiProvider').value;
  if (!VALID_AI_PROVIDERS.includes(provider)) throw new Error(`不支援的 AI 供應商：${provider}`);
  if (window.electronAPI?.clearAiKey) await window.electronAPI.clearAiKey(provider);
  await fetch(`${API_BASE}/api/ai/runtime-key`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider, apiKey: '' }) });
  const response = await fetch(`${API_BASE}/api/ai/key?provider=${encodeURIComponent(provider)}`, { method: 'DELETE' });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '清除金鑰失敗');
  const keyInput = document.getElementById('aiApiKey');
  keyInput.value = '';
  keyInput.dataset.hasKey = 'false';
  keyInput.placeholder = '請輸入此供應商的 API Key';
  setAiSettingsStatus('目前供應商的 API Key 已清除');
}

function glossaryFromEditor() {
  return document.getElementById('aiGlossary').value.split(/\r?\n/).map((line) => {
    const [source, target, note = ''] = line.split('|').map((part) => part.trim());
    return { source, target, note, caseSensitive: false, doNotTranslate: target === '!keep' };
  }).filter((item) => item.source && item.target);
}

async function loadAiProjectSettings() {
  if (!jobId) return;
  try {
    const response = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/ai-project-settings`);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    state.aiProjectSettings = result.settings;
    document.getElementById('aiGlossary').value = result.settings.glossary.map((item) => `${item.source} | ${item.doNotTranslate ? '!keep' : item.target} | ${item.note || ''}`).join('\n');
    showAiPromptTemplate();
  } catch (error) { setAiSettingsStatus(`專案 AI 設定載入失敗：${error.message}`); }
}

function showAiPromptTemplate() {
  const mode = document.getElementById('aiPromptMode').value;
  document.getElementById('aiPromptTemplate').value = state.aiProjectSettings.prompts?.[mode] || '';
}

async function saveAiProjectSettings() {
  const mode = document.getElementById('aiPromptMode').value;
  state.aiProjectSettings.prompts = { ...(state.aiProjectSettings.prompts || {}), [mode]: document.getElementById('aiPromptTemplate').value.trim() };
  const response = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/ai-project-settings`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ glossary: glossaryFromEditor(), prompts: state.aiProjectSettings.prompts }) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '儲存專案 AI 設定失敗');
  state.aiProjectSettings = result.settings;
}

function exportAiGlossary() {
  const blob = new Blob([JSON.stringify(glossaryFromEditor(), null, 2)], { type: 'application/json' });
  const anchor = document.createElement('a'); anchor.href = URL.createObjectURL(blob); anchor.download = `glossary-${jobId}.json`; anchor.click(); URL.revokeObjectURL(anchor.href);
}

async function importAiGlossary() {
  const file = document.getElementById('aiGlossaryFile').files[0];
  if (!file) throw new Error('請先選擇 CSV 或 JSON 術語表');
  const response = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/ai-glossary-import`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ format: file.name.toLowerCase().endsWith('.csv') ? 'csv' : 'json', content: await file.text() }) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '匯入失敗');
  state.aiProjectSettings = result.settings;
  document.getElementById('aiGlossary').value = result.settings.glossary.map((item) => `${item.source} | ${item.doNotTranslate ? '!keep' : item.target} | ${item.note || ''}`).join('\n');
  setAiSettingsStatus(`已匯入 ${result.settings.glossary.length} 筆術語`);
}

async function loadAiProviderProfile() {
  const provider = document.getElementById('aiProvider').value;
  if (!VALID_AI_PROVIDERS.includes(provider)) {
    setAiSettingsStatus(`不支援的 AI 供應商：${provider}`);
    return;
  }
  const response = await fetch(`${API_BASE}/api/ai/profile?provider=${encodeURIComponent(provider)}`);
  const result = await response.json();
  if (!response.ok) return;
  const profile = result.profile || {};
  const defaults = {
    openai: 'https://api.openai.com/v1',
    groq: 'https://api.groq.com/openai/v1',
    gemini: 'https://generativelanguage.googleapis.com',
    anthropic: 'https://api.anthropic.com',
    azure: '',
    'openai-compatible': '',
    ollama: 'http://127.0.0.1:11434/v1',
    'lm-studio': 'http://127.0.0.1:1234/v1',
  };
  document.getElementById('aiBaseUrl').value = profile.baseUrl || defaults[provider] || '';
  document.getElementById('aiModel').value = profile.model || '';
  const azure = provider === 'azure';
  document.getElementById('aiDeployment').value = azure ? (profile.deployment || '') : '';
  document.getElementById('aiDeployment').disabled = !azure;
  document.getElementById('aiApiVersion').value = azure ? (profile.apiVersion || '2024-12-01-preview') : '';
  document.getElementById('aiApiVersion').disabled = !azure;
  document.getElementById('aiBatchSize').value = profile.batchSize || (['ollama', 'lm-studio'].includes(provider) ? 8 : 30);
  const keyInput = document.getElementById('aiApiKey');
  keyInput.value = '';
  keyInput.dataset.hasKey = result.hasApiKey ? 'true' : 'false';
  keyInput.placeholder = result.hasApiKey ? '此供應商已有安全金鑰' : (isLoopbackAiUrl(document.getElementById('aiBaseUrl').value) ? '本機 loopback 端點可留空' : '請輸入此供應商的 API Key');
  state.aiProviderProfileSnapshot = providerProfileSnapshot({ provider, ...profile, baseUrl: profile.baseUrl || defaults[provider] || '' });
  updateAiPrivacyStatus();
  setAiSettingsStatus(`已切換供應商；JSON Schema：${result.capabilities.jsonSchema ? '支援' : '依服務而定'}，模型列表：${result.capabilities.modelList ? '支援' : '不支援'}`);
}

function showAiModels(models = []) {
  const datalist = document.getElementById('aiModelOptions');
  datalist.replaceChildren(...models.map((model) => {
    const option = document.createElement('option');
    option.value = model.id;
    return option;
  }));
}

async function loadAiModels() {
  setAiSettingsStatus('正在載入模型清單…');
  try {
    const response = await fetch(`${API_BASE}/api/ai/models`);
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || `HTTP ${response.status}`);
    showAiModels(result.models);
    setAiSettingsStatus(`已載入 ${result.models.length} 個模型；端點：${result.endpointPrivacy === 'local' ? '本機' : '雲端／遠端'}`);
  } catch (error) {
    setAiSettingsStatus(`模型載入失敗：${error.message}`);
  }
}

async function discoverLocalAi() {
  const button = document.getElementById('discoverLocalAi');
  button.disabled = true;
  setAiSettingsStatus('正在掃描 Ollama 與 LM Studio…');
  try {
    const response = await fetch(`${API_BASE}/api/ai/local-services`);
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || `HTTP ${response.status}`);
    const available = result.services.filter((service) => service.available);
    if (!available.length) throw new Error('找不到已啟動的 Ollama 或 LM Studio 本機服務');
    const selected = available[0];
    document.getElementById('aiProvider').value = selected.provider;
    document.getElementById('aiBaseUrl').value = selected.baseUrl;
    showAiModels(selected.models.map((id) => ({ id })));
    if (!document.getElementById('aiModel').value && selected.models.length) document.getElementById('aiModel').value = selected.models[0];
    document.getElementById('aiBatchSize').value = 8;
    updateAiPrivacyStatus();
    setAiSettingsStatus(`已找到 ${selected.label}，共 ${selected.models.length} 個模型；請儲存設定`);
  } catch (error) {
    setAiSettingsStatus(`本機掃描失敗：${error.message}`);
  } finally {
    button.disabled = false;
  }
}

async function inspectAiModel() {
  const button = document.getElementById('inspectAiModel');
  button.disabled = true;
  setAiSettingsStatus('正在檢查模型 JSON 與繁體中文能力…');
  try {
    const response = await fetch(`${API_BASE}/api/ai/capabilities`, { method: 'POST' });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || `HTTP ${response.status}`);
    const capability = result.capabilities;
    const context = capability.contextLength ? `${capability.contextLength} tokens` : '服務未提供';
    setAiSettingsStatus(`模型能力：模型${capability.modelAvailable ? '存在' : '未列出'}；JSON ${capability.jsonOutput ? '通過' : '失敗'}；繁中指令 ${capability.traditionalChinese ? '通過' : '需人工確認'}；context ${context}`);
  } catch (error) {
    setAiSettingsStatus(`模型能力檢查失敗：${error.message}`);
  } finally {
    button.disabled = false;
  }
}

async function testAiConnection() {
  const button = document.getElementById('testAiConnection');
  const settings = collectAiSettings();
  if (!VALID_AI_PROVIDERS.includes(settings.provider)) {
    setAiSettingsStatus(`連線失敗：不支援的 AI 供應商：${settings.provider}`);
    return;
  }
  const result = await runProviderConnectionTest({
    button,
    savedProfile: state.aiProviderProfileSnapshot,
    currentSettings: settings,
    hasSavedKey: document.getElementById('aiApiKey').dataset.hasKey === 'true',
    request: () => fetch(`${API_BASE}/api/ai/test`, { method: 'POST' }),
    setStatus: setAiSettingsStatus,
  });
  if (result) {
    const badge = document.getElementById('aiConnectionBadge');
    badge.textContent = 'AI 已連線';
    badge.classList.remove('offline');
  }
}

function setAiProgress(progress, message) {
  const wrap = document.getElementById('aiProgressWrap');
  const percent = progress?.totalCues ? Math.round((progress.processedCues / progress.totalCues) * 100) : 0;
  wrap.hidden = false;
  document.getElementById('aiProgress').value = percent;
  document.getElementById('aiProgressPercent').textContent = `${percent}%`;
  const retryMessage = progress?.retryAttempt
    ? `第 ${progress.activeBatch} 批受限或失敗，第 ${progress.retryAttempt} 次重試，等待 ${Math.ceil((progress.retryWaitMs || 0) / 1000)} 秒${progress.retryTimeoutSeconds ? `；本次逾時上限 ${progress.retryTimeoutSeconds} 秒` : ''}`
    : '';
  const repairMessage = progress?.validationRepair
    ? (progress.validationRepairReason === 'length'
      ? `第 ${progress.activeBatch || 0} 批回應文字過長，正在要求 Ollama 重新輸出`
      : `第 ${progress.activeBatch || 0} 批回應格式不符，正在要求 Ollama 重新輸出 JSON`)
    : '';
  document.getElementById('aiProgressText').textContent = message || retryMessage || repairMessage || `第 ${progress?.completedBatches || 0}／${progress?.totalBatches || 0} 批・累計重試 ${progress?.totalRetries || 0} 次`;
}

function setAiRunning(running) {
  state.aiPollingGeneration = (Number(state.aiPollingGeneration) || 0) + 1;
  state.aiPolling = running;
  document.getElementById('runAiOptimize').disabled = running;
  document.getElementById('cancelAiOptimize').hidden = !running;
  if (running) document.getElementById('resumeAiOptimize').hidden = true;
}

async function requestAiApi(pathname, options = {}, operation = 'AI 請求') {
  let response;
  try {
    response = await fetch(`${API_BASE}${pathname}`, options);
  } catch (error) {
    throw normalizeAiFetchError(error, { apiBase: API_BASE, operation });
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw invalidAiApiResponseError({ apiBase: API_BASE, operation });
  }
  if (!response.ok || !result.ok) {
    const error = new Error(result.error || `HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return result;
}

async function requestAiStatusWithRetry() {
  return fetchAiStatusWithRetry({
    request: () => requestAiApi(`/api/jobs/${encodeURIComponent(jobId)}/ai-optimize`, { cache: 'no-store' }, '讀取 AI 優化狀態'),
    maxRetries: 2,
    onRetry: async ({ attempt }) => {
      setAiProgress(null, `本機字幕服務暫時無法連線，正在重試（${attempt}/2）…`);
      await new Promise((resolve) => setTimeout(resolve, 700 * attempt));
    },
  });
}

function aiRequestCues() {
  const scope = document.getElementById('aiScope').value;
  const mode = document.getElementById('aiPromptMode').value || 'proofread';
  return selectAiCues({ cues: state.cues, scope, mode, selectedCueIds: state.selectedCueIds, search: state.search, qualityFilter: state.qualityFilter, activeIndex: state.activeIndex });
}

function updateAiScopeEstimate() {
  const count = aiRequestCues().length;
  const batchSize = Math.max(1, Number(document.getElementById('aiBatchSize').value) || 30);
  document.getElementById('aiScopeEstimate').textContent = `預計 ${count} 段・約 ${Math.ceil(count / batchSize)} 批`;
}

async function runAiOptimize() {
  const cues = aiRequestCues();
  if (!cues.length) {
    statusMessage(document.getElementById('aiScope').value === 'selected' ? '請先選取一段字幕' : '沒有可優化的字幕');
    return;
  }
  setAiToolbarCollapsed(false);
  const mode = document.getElementById('aiPromptMode').value || 'proofread';
  state.aiSuggestions.clear();
  updateAiSuggestionActions();
  renderCueList();
  setAiRunning(true);
  const generation = state.aiPollingGeneration;
  setAiProgress({ processedCues: 0, totalCues: cues.length, completedBatches: 0, totalBatches: 1 }, '正在啟動 AI 優化…');
  let awaitingStart = true;
  try {
    const result = await requestAiApi(`/api/jobs/${encodeURIComponent(jobId)}/ai-optimize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cues,
        mode,
        preserveTiming: document.getElementById('aiPreserveTiming').checked,
        language: getAiLanguage(),
        search: document.getElementById('aiScope').value === 'search' ? state.search : '',
        instructions: document.getElementById('aiInstructions').value.trim(),
      }),
    }, '啟動 AI 優化');
    if (state.aiPollingGeneration !== generation) return;
    awaitingStart = false;
    await pollAiOptimization();
  } catch (error) {
    const ownsState = state.aiPollingGeneration === generation
      || (!awaitingStart && !state.aiPolling && state.aiPollingGeneration === generation + 1);
    if (!ownsState) return;
    if (isNetworkFetchFailure(error)) {
      const recovered = await restoreAiOptimizationStatus({ silent: true });
      if (!recovered && state.aiPollingGeneration !== generation) return;
      if (['running', 'completed', 'cancelled'].includes(recovered?.status)) return;
      if (recovered?.status === 'failed' || recovered?.status === 'interrupted') {
        error = new Error(recovered.error || error.message);
      }
    }
    setAiRunning(false);
    setAiProgress(null, `AI 優化失敗：${error.message}`);
    statusMessage(`AI 優化失敗：${error.message}`);
  }
}

async function pollAiOptimization() {
  const generation = state.aiPollingGeneration;
  const active = () => state.aiPolling && state.aiPollingGeneration === generation;
  while (active()) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    if (!active()) return;
    let result;
    try {
      result = await requestAiStatusWithRetry();
    } catch (error) {
      if (!active()) return;
      throw error;
    }
    if (!active()) return;
    setAiProgress(result.progress, result.status === 'running' ? undefined : `AI 任務：${result.status}`);
    if (result.status === 'running') continue;
    setAiRunning(false);
    if (result.status === 'completed') {
      state.aiSessionId = result.sessionId || '';
      state.aiSuggestions = new Map((result.result?.suggestions || []).map((item) => [String(item.id), item]));
      updateAiSuggestionActions();
      renderCueList();
      statusMessage(`AI 優化完成：${state.aiSuggestions.size} 段有修改建議，請逐項確認`);
      updateAiSessionControls();
      return;
    }
    if (result.status === 'cancelled') {
      document.getElementById('resumeAiOptimize').hidden = !result.retryable;
      statusMessage('AI 優化已取消，原字幕未變更');
      return;
    }
    document.getElementById('resumeAiOptimize').hidden = !result.retryable;
    throw new Error(result.error || 'AI 優化失敗');
  }
}

async function restoreAiOptimizationStatus({ silent = false } = {}) {
  if (!jobId) return null;
  const generation = state.aiPollingGeneration;
  try {
    const result = await requestAiStatusWithRetry();
    if (state.aiPollingGeneration !== generation) return null;
    if (result.status === 'running') {
      setAiRunning(true);
      setAiProgress(result.progress, '正在恢復 AI 任務狀態…');
      pollAiOptimization().catch((error) => statusMessage(`AI 狀態恢復失敗：${error.message}`));
      return result;
    }
    setAiRunning(false);
    if (result.status === 'completed' && result.result) {
      state.aiSessionId = result.sessionId || '';
      state.aiSuggestions = new Map((result.result.suggestions || []).map((item) => [String(item.id), item]));
      updateAiSuggestionActions();
      renderCueList();
      setAiProgress(result.progress, '先前 AI 優化已完成，請確認建議');
      updateAiSessionControls();
      return result;
    }
    if (['failed', 'interrupted', 'cancelled'].includes(result.status)) {
      document.getElementById('resumeAiOptimize').hidden = !result.retryable;
      setAiProgress(result.progress, result.error || 'AI 任務可繼續');
    }
    return result;
  } catch (error) {
    if (state.aiPollingGeneration !== generation) return null;
    if (error?.status === 404 || /^HTTP 404$/.test(String(error?.message || ''))) return null;
    if (!silent) statusMessage(`AI 狀態恢復失敗：${error.message}`);
    return null;
  }
}

async function resumeAiOptimize() {
  setAiToolbarCollapsed(false);
  const button = document.getElementById('resumeAiOptimize');
  button.disabled = true;
  try {
    const result = await requestAiApi(`/api/jobs/${encodeURIComponent(jobId)}/resume-ai-optimize`, { method: 'POST' }, '恢復 AI 優化');
    setAiRunning(true);
    setAiProgress(result.progress, `從第 ${Number(result.resumedFromBatch || 0) + 1} 批繼續`);
    await pollAiOptimization();
  } catch (error) {
    statusMessage(`恢復 AI 任務失敗：${error.message}`);
  } finally {
    button.disabled = false;
  }
}

async function cancelAiOptimize() {
  try {
    const response = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/cancel-ai-optimize`, { method: 'POST' });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || `HTTP ${response.status}`);
    setAiRunning(false);
    // An in-flight poll can still deliver its pre-cancel 'running' snapshot.
    // Reconcile checkpoint/resume controls without relying on that old loop.
    const generation = state.aiPollingGeneration;
    const restored = await restoreAiOptimizationStatus({ silent: true });
    if ((!restored && state.aiPollingGeneration !== generation)
      || (restored && restored.status !== 'cancelled')) return;
    setAiProgress(null, 'AI 優化已取消');
    statusMessage('AI 優化已取消，原字幕未變更');
  } catch (error) {
    statusMessage(`取消失敗：${error.message}`);
  }
}

function acceptAiSuggestion(index) {
  const cue = state.cues[index];
  const suggestion = cue ? state.aiSuggestions.get(String(cue.id)) : null;
  if (!cue || !suggestion) return;
  state.aiSuggestions.delete(String(cue.id));
  recordAiDecision(cue.id, 'accepted');
  updateCue(index, suggestion.text, 'translatedText');
  updateAiSuggestionActions();
  renderCueList();
  statusMessage(`已接受第 ${index + 1} 段 AI 建議，時間碼未變更`);
}

function rejectAiSuggestion(index) {
  const cue = state.cues[index];
  if (!cue) return;
  state.aiSuggestions.delete(String(cue.id));
  recordAiDecision(cue.id, 'skipped');
  updateAiSuggestionActions();
  renderCueList();
  statusMessage(`已略過第 ${index + 1} 段 AI 建議`);
}

function updateAiSuggestionActions() {
  const count = state.aiSuggestions.size;
  document.getElementById('aiSuggestionActions').hidden = count === 0;
  document.getElementById('aiSuggestionSummary').textContent = count
    ? `本次 AI 已完成；有 ${count} 段建議待你確認`
    : '本次 AI 已完成；目前沒有待確認建議';
}

function acceptAllAiSuggestions() {
  let accepted = 0;
  const decisions = {};
  state.cues.forEach((cue, index) => {
    const suggestion = state.aiSuggestions.get(String(cue.id));
    if (!suggestion) return;
    cue.translatedText = suggestion.text;
    cue.text = cue.translatedText || cue.sourceText;
    decisions[String(cue.id)] = 'accepted';
    syncChangedState(index);
    accepted += 1;
  });
  state.aiSuggestions.clear();
  updateAiSuggestionActions();
  renderCueList();
  updateStats();
  updateActiveCue(true);
  if (accepted) markReviewDirty();
  recordAiDecisions(decisions);
  statusMessage(`已接受 ${accepted} 段 AI 建議，所有時間碼維持不變`);
}

function rejectAllAiSuggestions() {
  const rejected = state.aiSuggestions.size;
  const decisions = Object.fromEntries([...state.aiSuggestions.keys()].map((id) => [id, 'skipped']));
  state.aiSuggestions.clear();
  updateAiSuggestionActions();
  renderCueList();
  recordAiDecisions(decisions);
  statusMessage(`已略過 ${rejected} 段 AI 建議，原字幕未變更`);
}

function updateAiSessionControls() {
  const available = Boolean(state.aiSessionId);
  document.getElementById('undoAiSession').disabled = !available;
  document.getElementById('redoAiSession').disabled = !available;
  document.getElementById('aiSessionSummary').textContent = available
    ? `本次紀錄：${state.aiSessionId.slice(0, 8)}；可查看決策、撤銷或重新套用`
    : '尚無 AI 優化紀錄';
}

function recordAiDecision(id, decision) { return recordAiDecisions({ [String(id)]: decision }); }
async function recordAiDecisions(decisions) {
  if (!state.aiSessionId || !Object.keys(decisions).length) return;
  await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/ai-session-decisions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: state.aiSessionId, decisions }) });
}

async function applyAiSessionDirection(direction) {
  if (!state.aiSessionId) return;
  const response = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/${direction === 'undo' ? 'undo-ai-session' : 'redo-ai-session'}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: state.aiSessionId, cues: state.cues.map((cue) => ({ id: cue.id, text: cue.text })) }) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'AI Session 操作失敗');
  for (const change of result.changes) {
    const index = state.cues.findIndex((cue) => String(cue.id) === String(change.id));
    if (index >= 0) updateCue(index, change.text, 'translatedText');
  }
  renderCueList();
  statusMessage(`${direction === 'undo' ? '撤銷' : '重新套用'} ${result.changes.length} 段；${result.conflicts.length} 段因後續人工修改而保留`);
}

async function loadProjectPreset() {
  if (!jobId) {
    statusMessage('缺少任務 ID');
    return;
  }

  try {
    statusMessage('載入任務影片與字幕...');
    const response = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/review-data`, { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
    state.videoFileName = data.videoFileName || '';
    state.subtitleFileName = data.subtitleFileName || '';
    el.reviewVideo.src = data.videoUrl;
    loadSrtText(data.subtitle, `已載入任務 ${jobId}`, data.bilingualCues, data.bilingualLayout);
    loadJobWaveform();
    loadSavedPageIndex();
    restoreAiOptimizationStatus();
  } catch (error) {
    statusMessage(`載入失敗：${error.message}`);
  }
}

async function loadSavedPageIndex() {
  if (!jobId) return;
  try {
    const response = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/page-index`, { cache: 'no-store' });
    const result = await response.json();
    if (result.loaded && result.sourceMatches === false) {
      state.pageIndex = null;
      updatePageIndexStatus('影片已變更，請重匯');
      return;
    }
    if (!response.ok || !result.ok) throw new Error(result.error || `HTTP ${response.status}`);
    if (!result.loaded) {
      state.pageIndex = null;
      updatePageIndexStatus('尚未匯入');
      return;
    }
    if (!result.sourceMatches) {
      state.pageIndex = null;
      updatePageIndexStatus('影片已變更，請重匯');
      return;
    }
    state.pageIndex = result;
    updatePageIndexStatus(`已載入 ${result.pageCount} 頁`);
  } catch (error) {
    state.pageIndex = null;
    updatePageIndexStatus('索引讀取失敗');
    statusMessage(`分頁索引無法使用：${error.message}`);
  }
}

function updatePageIndexStatus(message) {
  const badge = document.getElementById('pageIndexStatus');
  const exportButton = document.getElementById('exportPageSubtitles');
  badge.textContent = message;
  badge.title = state.pageIndex?.title || message;
  exportButton.disabled = !state.pageIndex?.loaded || state.pageIndex?.sourceMatches === false;
}

async function handleEcmxPageIndexFile(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  if (!jobId) {
    statusMessage('請先開啟任務，再匯入 ECMX 分頁索引');
    return;
  }
  if (!/\.js$/iu.test(file.name)) {
    statusMessage('請選擇 ECMX config.js 檔案');
    return;
  }
  const button = document.getElementById('loadEcmxPageIndex');
  button.disabled = true;
  updatePageIndexStatus('正在解析…');
  try {
    const body = new FormData();
    body.append('configFile', file, file.name);
    const response = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/page-index/preview`, { method: 'POST', body });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || `HTTP ${response.status}`);
    state.pageIndexPreviewId = result.previewId;
    state.pageIndexPreview = result;
    renderEcmxPageIndexImportPreview(result);
    statusMessage(`已讀取 ${result.pages.length} 頁索引，等待確認`);
  } catch (error) {
    updatePageIndexStatus(state.pageIndex?.loaded ? `已載入 ${state.pageIndex.pageCount} 頁` : '尚未匯入');
    statusMessage(`匯入分頁索引失敗：${error.message}`);
  } finally {
    button.disabled = false;
  }
}

function renderEcmxPageIndexImportPreview(preview) {
  state.pageSubtitleModalMode = 'import';
  document.getElementById('pageSubtitleTitle').textContent = '匯入分頁索引預覽';
  document.getElementById('pageSubtitleDescription').textContent = '確認 ECMX 頁名、來源影片與時長後，才會保存此索引。';
  const mismatchNote = preview.durationMismatch
    ? `<p class="page-subtitle-warning">ECMX 宣告時長 ${formatPageSubtitleTime(preview.declaredDuration)}，原始影片實際時長 ${formatPageSubtitleTime(preview.sourceDuration)}，差異 ${formatPageSubtitleTime(Math.abs(preview.durationDifference))}。分頁結尾依原始影片實際時長計算。</p>`
    : '';
  const ignoredNote = preview.ignoredNegativeIndexes
    ? `<p class="page-subtitle-warning">已略過 ${preview.ignoredNegativeIndexes} 筆負時間索引；這些項目不會形成字幕分頁。</p>`
    : '';
  document.getElementById('pageSubtitleModalBody').innerHTML = `
    <div class="page-subtitle-info-grid">
      <div class="page-subtitle-info"><span>ECMX 標題</span><strong>${escapeHtml(String(preview.title || ''))}</strong></div>
      <div class="page-subtitle-info"><span>任務原始影片</span><strong>${escapeHtml(String(preview.sourceVideoName || ''))}</strong></div>
      <div class="page-subtitle-info"><span>ECMX 宣告時長</span><strong>${formatPageSubtitleTime(preview.declaredDuration)}</strong></div>
      <div class="page-subtitle-info"><span>原始影片實際時長</span><strong>${formatPageSubtitleTime(preview.sourceDuration)}</strong></div>
    </div>
    ${renderPageSubtitleTable(preview.pages, 'import')}
    ${mismatchNote}${ignoredNote}
    <label class="page-subtitle-confirm"><input id="confirmPageIndexDetails" type="checkbox"><span>我已確認 ECMX 標題、任務原始影片與影片時長相符，並檢查上方頁面索引。</span></label>`;
  document.getElementById('pageSubtitleModalStatus').textContent = '';
  document.getElementById('cancelPageSubtitle').textContent = '取消';
  document.getElementById('cancelPageSubtitle').hidden = false;
  document.getElementById('confirmPageIndexImport').hidden = false;
  document.getElementById('confirmPageIndexImport').disabled = true;
  document.getElementById('confirmPageSubtitleExport').hidden = true;
  document.getElementById('openPageSubtitleFolder').hidden = true;
  openPageSubtitleModal();
}

async function confirmEcmxPageIndexImport() {
  const button = document.getElementById('confirmPageIndexImport');
  if (!state.pageIndexPreviewId || !document.getElementById('confirmPageIndexDetails')?.checked) return;
  button.disabled = true;
  document.getElementById('pageSubtitleModalStatus').textContent = '正在保存分頁索引…';
  try {
    const response = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/page-index`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ previewId: state.pageIndexPreviewId, confirmed: true }),
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || `HTTP ${response.status}`);
    state.pageIndex = { ...result, loaded: true, sourceMatches: true };
    state.pageIndexPreviewId = '';
    state.pageIndexPreview = null;
    updatePageIndexStatus(`已載入 ${result.pageCount} 頁`);
    closePageSubtitleModal();
    statusMessage(`已匯入「${result.title}」：${result.pageCount} 頁`);
  } catch (error) {
    button.disabled = false;
    document.getElementById('pageSubtitleModalStatus').textContent = `匯入失敗：${error.message}`;
  }
}

async function openPageSubtitleExportPreview() {
  if (!jobId || !state.pageIndex?.loaded || state.pageIndex?.sourceMatches === false) {
    statusMessage('請先匯入並確認有效的 ECMX 分頁索引');
    return;
  }
  if (state.dirty && !await saveSrt({ silent: true })) return;
  state.pageSubtitleTimeMode = 'page-zero';
  await refreshPageSubtitlePreview();
}

async function refreshPageSubtitlePreview() {
  const button = document.getElementById('exportPageSubtitles');
  button.disabled = true;
  statusMessage('正在計算各頁字幕數量…');
  try {
    const response = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/page-subtitles/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ timeMode: state.pageSubtitleTimeMode }),
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || `HTTP ${response.status}`);
    state.pageSubtitlePreview = result;
    renderPageSubtitleExportPreview(result);
    statusMessage(`分頁字幕預覽完成：${result.pages.length} 頁`);
  } catch (error) {
    statusMessage(`分頁字幕預覽失敗：${error.message}`);
    if (/原始影片已變更|請重新匯入 config.js/u.test(error.message)) {
      state.pageIndex = null;
      updatePageIndexStatus('影片已變更，請重匯');
    }
  } finally {
    button.disabled = !state.pageIndex?.loaded || state.pageIndex?.sourceMatches === false;
  }
}

function renderPageSubtitleExportPreview(preview) {
  state.pageSubtitleModalMode = 'export-preview';
  state.pageSubtitleExportId = '';
  document.getElementById('pageSubtitleTitle').textContent = '分頁字幕匯出預覽';
  document.getElementById('pageSubtitleDescription').textContent = `${preview.title}・${preview.sourceVideoName}`;
  const crossPageCount = preview.pages.reduce((sum, page) => sum + Number(page.crossPageCueCount || 0), 0);
  const emptyPageCount = preview.pages.filter((page) => !page.cueCount).length;
  const crossNote = crossPageCount
    ? `<p class="page-subtitle-warning">${crossPageCount} 筆跨頁片段已按頁界裁切，請於匯出後人工檢查。</p>`
    : '';
  const emptyNote = emptyPageCount
    ? `<p class="page-subtitle-warning">${emptyPageCount} 頁沒有字幕，不會產生空白 SRT；頁面資訊仍會保存在匯出清單。</p>`
    : '';
  document.getElementById('pageSubtitleModalBody').innerHTML = `
    <label class="page-subtitle-time-mode">時間碼
      <select id="pageSubtitleTimeMode"><option value="page-zero"${preview.timeMode === 'page-zero' ? ' selected' : ''}>分頁從零開始（逐頁匯入）</option><option value="video"${preview.timeMode === 'video' ? ' selected' : ''}>影片時間軸（全片累計）</option></select>
    </label>
    ${renderPageSubtitleTable(preview.pages, 'export', preview.timeMode)}${crossNote}${emptyNote}`;
  document.getElementById('pageSubtitleModalStatus').textContent = '';
  document.getElementById('cancelPageSubtitle').textContent = '取消';
  document.getElementById('cancelPageSubtitle').hidden = false;
  document.getElementById('confirmPageIndexImport').hidden = true;
  document.getElementById('confirmPageSubtitleExport').hidden = false;
  document.getElementById('confirmPageSubtitleExport').disabled = false;
  document.getElementById('openPageSubtitleFolder').hidden = true;
  openPageSubtitleModal();
}

function renderPageSubtitleTable(pages, mode, timeMode) {
  const relative = mode === 'export' && timeMode === 'page-zero';
  if (!Array.isArray(pages) || !pages.length) return '<p class="page-subtitle-empty">沒有可用的分頁索引。</p>';
  const heading = mode === 'import'
    ? '<th>頁面</th><th>原始影片時間範圍</th>'
    : '<th>頁面</th><th>原片保留範圍</th><th>頁長</th><th>字幕輸出起訖</th><th>字幕數</th><th>跨頁字幕</th><th>檢查</th>';
  const range = (a, b) => `${formatPageSubtitleTime(a)} – ${formatPageSubtitleTime(b)}`;
  const rows = pages.map((page) => {
    const title = escapeHtml(String(page.title || `第 ${page.number} 頁`));
    const label = `<td>${Number(page.number) || ''}．${title}</td>`;
    if (mode === 'import') return `<tr>${label}<td class="page-subtitle-range">${range(page.start, page.end)}</td></tr>`;
    const offset = relative ? page.start : 0;
    const output = page.cueCount ? range(page.firstStart - offset, page.lastEnd - offset) : '—';
    return `<tr>${label}
      <td class="page-subtitle-range">${range(page.sourceStart, page.sourceEnd)}</td>
      <td>${formatPageSubtitleTime(page.end - page.start)}</td>
      <td class="page-subtitle-range">${output}</td>
      <td>${Number(page.cueCount)}</td><td>${Number(page.crossPageCueCount)}</td>
      <td>${page.cueCount ? '通過' : '空頁略過'}</td></tr>`;
  }).join('');
  return `<div class="page-subtitle-table-wrap"><table class="page-subtitle-table"><thead><tr>${heading}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

async function confirmPageSubtitleExport() {
  const button = document.getElementById('confirmPageSubtitleExport');
  if (!state.pageSubtitlePreview) return;
  button.disabled = true;
  document.getElementById('pageSubtitleModalStatus').textContent = '正在建立分頁字幕檔…';
  try {
    const response = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/page-subtitles/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ timeMode: state.pageSubtitleTimeMode }),
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || `HTTP ${response.status}`);
    state.pageSubtitleExportId = result.exportId;
    renderPageSubtitleExportComplete(result);
    statusMessage(`分頁字幕匯出完成：${result.files.length} 個 SRT 檔`);
  } catch (error) {
    button.disabled = false;
    document.getElementById('pageSubtitleModalStatus').textContent = `匯出失敗：${error.message}`;
  }
}

function renderPageSubtitleExportComplete(result) {
  state.pageSubtitleModalMode = 'export-complete';
  document.getElementById('pageSubtitleTitle').textContent = '分頁字幕匯出完成';
  document.getElementById('pageSubtitleDescription').textContent = `已完成 ${result.pageCount} 頁索引；產生 ${result.files.length} 個 SRT 檔。`;
  const rows = result.files.map((file) => `
    <div class="page-subtitle-download-row"><span>第 ${Number(file.pageNumber)} 頁・${escapeHtml(String(file.name))}（${Number(file.cueCount)} 段）</span>
      <button class="review-button page-subtitle-download-file" type="button" data-name="${escapeHtml(String(file.name))}" data-export-id="${escapeHtml(String(result.exportId))}">下載</button></div>`).join('');
  document.getElementById('pageSubtitleModalBody').innerHTML = result.files.length
    ? `<p class="page-subtitle-confirm">SRT 已保存於此任務的分頁字幕匯出目錄，可逐檔下載或在桌面 APP 開啟資料夾。</p><div class="page-subtitle-downloads">${rows}</div>`
    : '<p class="page-subtitle-empty">所有頁面皆無字幕，因此只保存匯出清單，沒有產生空白 SRT。</p>';
  document.getElementById('pageSubtitleModalStatus').textContent = '';
  document.getElementById('cancelPageSubtitle').textContent = '關閉';
  document.getElementById('confirmPageIndexImport').hidden = true;
  document.getElementById('confirmPageSubtitleExport').hidden = true;
  document.getElementById('openPageSubtitleFolder').hidden = false;
  document.getElementById('pageSubtitleModal').classList.add('open');
}

function handlePageSubtitleModalChange(event) {
  if (event.target.id === 'confirmPageIndexDetails') {
    document.getElementById('confirmPageIndexImport').disabled = !event.target.checked;
  }
  if (event.target.id === 'pageSubtitleTimeMode' && event.target.value !== state.pageSubtitleTimeMode) {
    state.pageSubtitleTimeMode = event.target.value;
    // The API returns page boundaries in video time for both modes.
    state.pageSubtitlePreview.timeMode = state.pageSubtitleTimeMode;
    renderPageSubtitleExportPreview(state.pageSubtitlePreview);
    document.getElementById('pageSubtitleTimeMode').focus();
  }
}

async function handlePageSubtitleModalClick(event) {
  const button = event.target.closest('.page-subtitle-download-file');
  if (!button) return;
  button.disabled = true;
  try {
    const query = new URLSearchParams({ exportId: button.dataset.exportId, name: button.dataset.name });
    const response = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/page-subtitles/file?${query}`, { cache: 'no-store' });
    if (!response.ok) {
      const result = await response.json();
      throw new Error(result.error || `HTTP ${response.status}`);
    }
    downloadBlob(await response.blob(), button.dataset.name);
  } catch (error) {
    document.getElementById('pageSubtitleModalStatus').textContent = `下載失敗：${error.message}`;
  } finally {
    button.disabled = false;
  }
}

async function openPageSubtitleExportFolder() {
  if (!state.pageSubtitleExportId) return;
  const button = document.getElementById('openPageSubtitleFolder');
  button.disabled = true;
  try {
    const response = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/page-subtitles/open-folder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ exportId: state.pageSubtitleExportId }),
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || `HTTP ${response.status}`);
    document.getElementById('pageSubtitleModalStatus').textContent = '已開啟匯出資料夾';
  } catch (error) {
    document.getElementById('pageSubtitleModalStatus').textContent = `開啟失敗：${error.message}`;
  } finally {
    button.disabled = false;
  }
}

function openPageSubtitleModal() {
  const modal = document.getElementById('pageSubtitleModal');
  if (!modal.classList.contains('open')) state.pageSubtitlePreviousFocus = document.activeElement;
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  const focusTarget = state.pageSubtitleModalMode === 'import'
    ? document.getElementById('confirmPageIndexImport')
    : state.pageSubtitleModalMode === 'export-preview'
      ? document.getElementById('confirmPageSubtitleExport')
      : document.getElementById('cancelPageSubtitle');
  focusTarget.focus();
}

function closePageSubtitleModal() {
  const modal = document.getElementById('pageSubtitleModal');
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  document.getElementById('cancelPageSubtitle').textContent = '取消';
  if (state.pageSubtitleModalMode === 'import') {
    state.pageIndexPreviewId = '';
    state.pageIndexPreview = null;
  }
  state.pageSubtitleModalMode = '';
  state.pageSubtitlePreviousFocus?.focus?.();
}

function formatPageSubtitleTime(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? formatSrtTime(number) : '—';
}

function handleVideoFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  el.reviewVideo.src = URL.createObjectURL(file);
  state.videoFileName = file.name;
  statusMessage(`已載入影片：${file.name}`);
  loadLocalFileWaveform(file);
}

async function loadJobWaveform() {
  if (!el.reviewWaveform) return;
  setWaveformStatus('正在從影片音軌產生真實聲波…');
  try {
    const response = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/waveform?points=640`, { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok || !Array.isArray(data.peaks)) throw new Error(data.error || `HTTP ${response.status}`);
    state.waveformPeaks = data.peaks;
    state.waveformDuration = Number(data.duration) || 0;
    el.reviewTimeline?.classList.add('is-ready');
    updateTimelineRuler(state.waveformDuration || el.reviewVideo.duration);
    drawWaveform();
  } catch (error) {
    state.waveformPeaks = [];
    el.reviewTimeline?.classList.remove('is-ready');
    setWaveformStatus(`聲波無法產生：${error.message}`);
    drawWaveform();
  }
}

async function loadLocalFileWaveform(file) {
  if (!el.reviewWaveform) return;
  setWaveformStatus('正在分析本機影片音軌…');
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) throw new Error('此系統不支援音訊解碼');
    const context = new AudioContextClass();
    try {
      const audioBuffer = await context.decodeAudioData(await file.arrayBuffer());
      state.waveformPeaks = downsampleAudioBuffer(audioBuffer, 640);
      state.waveformDuration = audioBuffer.duration;
    } finally {
      await context.close();
    }
    el.reviewTimeline?.classList.add('is-ready');
    updateTimelineRuler(state.waveformDuration);
    drawWaveform();
  } catch (error) {
    state.waveformPeaks = [];
    el.reviewTimeline?.classList.remove('is-ready');
    setWaveformStatus(`聲波無法產生：${error.message}`);
    drawWaveform();
  }
}

function downsampleAudioBuffer(audioBuffer, pointCount) {
  const peaks = new Array(pointCount).fill(0);
  const samples = audioBuffer.length;
  const channels = Array.from({ length: audioBuffer.numberOfChannels }, (_, index) => audioBuffer.getChannelData(index));
  for (let point = 0; point < pointCount; point += 1) {
    const start = Math.floor((point * samples) / pointCount);
    const end = Math.max(start + 1, Math.floor(((point + 1) * samples) / pointCount));
    let peak = 0;
    for (const channel of channels) {
      for (let sample = start; sample < end; sample += 1) peak = Math.max(peak, Math.abs(channel[sample] || 0));
    }
    peaks[point] = peak;
  }
  const high = Math.max(...peaks, 0.01);
  return peaks.map((value) => Math.min(1, Math.pow(value / high, 0.68)));
}

function setWaveformStatus(message) {
  el.reviewTimeline?.classList.remove('is-ready');
  if (el.waveformStatus) el.waveformStatus.textContent = message;
}

function drawWaveform() {
  const canvas = el.reviewWaveform;
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const context = canvas.getContext('2d');
  context.scale(ratio, ratio);
  context.clearRect(0, 0, width, height);
  context.fillStyle = '#f8fafc';
  context.fillRect(0, 0, width, height);
  if (!state.waveformPeaks.length) return;
  const center = height / 2;
  const barWidth = Math.max(1, width / state.waveformPeaks.length * 0.7);
  context.fillStyle = '#9dafc3';
  state.waveformPeaks.forEach((peak, index) => {
    const x = (index / state.waveformPeaks.length) * width;
    const barHeight = Math.max(2, peak * (height - 8));
    context.fillRect(x, center - barHeight / 2, barWidth, barHeight);
  });
  context.fillStyle = '#d2dce7';
  context.fillRect(0, center, width, 1);
}

function updateTimelineRuler(duration) {
  if (!el.timelineRuler || !Number.isFinite(duration) || duration <= 0) return;
  const values = [0, .25, .5, .75, 1].map((ratio) => formatClock(duration * ratio));
  el.timelineRuler.innerHTML = values.map((value) => `<span>${value}</span>`).join('');
}

function updateTimelinePlayhead() {
  if (!el.timelinePlayhead) return;
  const duration = el.reviewVideo.duration || state.waveformDuration;
  const ratio = Number.isFinite(duration) && duration > 0 ? el.reviewVideo.currentTime / duration : 0;
  el.timelinePlayhead.style.left = `${Math.max(0, Math.min(100, ratio * 100))}%`;
}

async function handleSrtFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  state.subtitleFileName = file.name;
  loadSrtText(await file.text(), `已載入字幕：${file.name}`);
}

function handleRuleFile(event) {
  const file = event.target.files[0];
  state.ruleFile = file || null;
  statusMessage(file ? `已載入規則檔：${file.name}` : '已清除規則檔');
}

function loadSrtText(text, message, bilingualCues = null, bilingualLayout = 'source-top') {
  state.cues = Array.isArray(bilingualCues) ? normalizeBilingualCues(bilingualCues) : parseSrtBilingual(text);
  state.bilingualLayout = bilingualLayout === 'translated-top' ? 'translated-top' : 'source-top';
  const layoutSelect = document.getElementById('bilingualLayout');
  if (layoutSelect) layoutSelect.value = state.bilingualLayout;
  state.aiSuggestions.clear();
  state.activeIndex = -1;
  state.changed.clear();
  state.dirty = false;
  state.changeVersion = 0;
  clearTimeout(state.autosaveTimer);
  renderCueList();
  updateStats();
  updateActiveCue(true);
  statusMessage(message);
}

function setStage(stage) {
  const burn = stage === 'burn';
  el.proofreadPanel.classList.toggle('active', !burn);
  el.burnPanel.classList.toggle('active', burn);
  el.stageProofread.classList.toggle('active', !burn);
  el.stageBurn.classList.toggle('active', burn);
  updateBurnPreview();
}

function applyInitialStage() {
  const params = new URLSearchParams(location.search);
  const stage = params.get('stage');
  if (stage === 'burn') setStage('burn');
  else setStage('proofread');
}

function parseSrt(text) {
  return text
    .replace(/^\uFEFF/, '')
    .replace(/\r/g, '')
    .split(/\n{2,}/)
    .map((block, index) => {
      const lines = block.split('\n').filter(Boolean);
      const timeIndex = lines.findIndex((line) => line.includes('-->'));
      if (timeIndex < 0) return null;
      const [startRaw, endRaw] = lines[timeIndex].split('-->').map((part) => part.trim());
      const body = lines.slice(timeIndex + 1).join('\n').trim();
      const start = parseTime(startRaw);
      const end = parseTime(endRaw);
      return {
        id: index + 1,
        start,
        end,
        startRaw,
        endRaw,
        originalStartRaw: startRaw,
        originalEndRaw: endRaw,
        text: body,
        originalText: body,
      };
    })
    .filter((cue) => cue && Number.isFinite(cue.start) && Number.isFinite(cue.end) && (cue.text || cue.end > cue.start));
}

function renderCueList() {
  el.cueList.innerHTML = '';
  const fragment = document.createDocumentFragment();
  const query = state.search.toLowerCase();
  const qualityCues = new Set(filterQualityCues(state.cues, state.qualityFilter).map((cue) => cue.id));
  state.cues.forEach((cue, index) => {
    if (query && !`${cue.sourceText} ${cue.translatedText}`.toLowerCase().includes(query)) return;
    if (!qualityCues.has(cue.id)) return;
    const quality = assessSubtitleCue(cue);
    const item = document.createElement('article');
    item.className = 'review-cue';
    item.dataset.index = String(index);
    item.classList.toggle('active', index === state.activeIndex);
    item.classList.toggle('changed', state.changed.has(index));
    item.classList.toggle('selected', state.selectedCueIds.has(String(cue.id)));
    const aiSuggestion = state.aiSuggestions.get(String(cue.id));
    const aiModeLabel = {
      proofread: '錯字與標點',
      breaks: '斷句優化',
      terms: '術語統一',
      fillers: '移除贅詞',
      translate: '翻譯',
    }[aiSuggestion?.mode] || 'AI 優化';
    item.innerHTML = `
      <div class="review-cue-number"><input class="review-cue-select" type="checkbox" aria-label="選取字幕 ${index + 1}" ${state.selectedCueIds.has(String(cue.id)) ? 'checked' : ''}><br>${index + 1}</div>
      <div class="review-cue-content">
        <div class="review-cue-meta">
          <div class="review-time">${escapeHtml(cue.startRaw)} <span>→</span> ${escapeHtml(cue.endRaw)}</div>
          <span class="${quality.reasons.length || hasRuleWarning(cue.translatedText) ? 'review-chip warn' : 'review-chip'}">${quality.reasons.length ? escapeHtml(`風險 ${quality.score} · ${quality.reasons.join('、')}`) : (hasRuleWarning(cue.translatedText) ? '待檢查' : '已確認')}</span>
          <button class="jump cue-more" type="button" title="跳到此字幕">•••</button>
        </div>
        <label class="bilingual-edit-field">原文<textarea class="source-text" aria-label="字幕 ${index + 1} 原文">${escapeHtml(cue.sourceText)}</textarea></label>
        <label class="bilingual-edit-field">譯文<textarea class="translated-text" aria-label="字幕 ${index + 1} 譯文">${escapeHtml(cue.translatedText)}</textarea></label>
        ${aiSuggestion ? `<div class="review-ai-suggestion">
          <div><strong>AI 建議</strong><span>${escapeHtml(aiModeLabel)}</span></div>
          <p>${escapeHtml(aiSuggestion.text)}</p>
          <div><button class="accept-ai-suggestion" type="button">接受</button><button class="reject-ai-suggestion" type="button">略過</button></div>
        </div>` : ''}
        <div class="cue-advanced-actions">
          <label class="duration-field">長度（秒）<input class="duration-input" type="number" min="0.1" step="0.1" value="${escapeHtml(formatDuration(cue.end - cue.start))}"></label>
          <div class="cue-mini-buttons"><button class="shorten-cue" type="button">縮短</button><button class="extend-cue" type="button">延長</button></div>
          <button class="split-cue" type="button">分割</button>
          <button class="merge-next" type="button">合併下段</button>
          <button class="delete-cue" type="button">刪除</button>
        </div>
      </div>
    `;
    fragment.appendChild(item);
  });
  el.cueList.appendChild(fragment);
}

function getCueEventIndex(event) {
  const item = event.target.closest('.review-cue');
  if (!item) return -1;
  const index = Number(item.dataset.index);
  return Number.isInteger(index) ? index : -1;
}

function handleCueListClick(event) {
  const index = getCueEventIndex(event);
  if (index < 0) return;
  if (event.target.closest('.review-cue-select')) {
    const id = String(state.cues[index].id);
    if (event.target.checked) state.selectedCueIds.add(id); else state.selectedCueIds.delete(id);
    event.target.closest('.review-cue')?.classList.toggle('selected', event.target.checked);
    updateAiScopeEstimate();
  }
  else if (event.target.closest('.jump')) jumpToCue(index);
  else if (event.target.closest('.shorten-cue')) adjustCueDuration(index, -getTimeAdjustSeconds());
  else if (event.target.closest('.extend-cue')) adjustCueDuration(index, getTimeAdjustSeconds());
  else if (event.target.closest('.split-cue')) splitCue(index, event.target.closest('.review-cue')?.querySelector('textarea'));
  else if (event.target.closest('.merge-next')) mergeCueWithNext(index);
  else if (event.target.closest('.delete-cue')) deleteCue(index);
  else if (event.target.closest('.accept-ai-suggestion')) acceptAiSuggestion(index);
  else if (event.target.closest('.reject-ai-suggestion')) rejectAiSuggestion(index);
}

function handleCueListInput(event) {
  if (!event.target.matches('textarea.source-text, textarea.translated-text')) return;
  const index = getCueEventIndex(event);
  if (index >= 0) updateCue(index, event.target.value, event.target.classList.contains('source-text') ? 'sourceText' : 'translatedText');
}

function handleCueListChange(event) {
  if (!event.target.matches('.duration-input')) return;
  const index = getCueEventIndex(event);
  if (index >= 0) setCueDuration(index, Number(event.target.value));
}

function updateCue(index, value, field = 'translatedText') {
  state.cues[index][field] = value;
  state.cues[index].text = state.cues[index].translatedText || state.cues[index].sourceText;
  syncChangedState(index);
  const cueNode = el.cueList.querySelector(`[data-index="${index}"]`);
  if (cueNode) {
    cueNode.classList.toggle('changed', state.changed.has(index));
    const chip = cueNode.querySelector('.review-chip');
    chip.className = hasRuleWarning(state.cues[index].translatedText) ? 'review-chip warn' : 'review-chip';
    chip.textContent = hasRuleWarning(state.cues[index].translatedText) ? '待檢查' : 'OK';
  }
  if (index === state.activeIndex) setActiveCue(index);
  updateStats();
  markReviewDirty();
}

function jumpToCue(index) {
  const cue = state.cues[index];
  if (!cue) return;
  el.reviewVideo.currentTime = cue.start;
  el.reviewVideo.play();
  setFollowCue(true);
  setActiveCue(index);
}

function updateActiveCue(force = false) {
  const time = el.reviewVideo.currentTime;
  const index = findCueIndexAtTime(time);
  if (index !== state.activeIndex || force) setActiveCue(index);
}

function findCueIndexAtTime(time) {
  const current = state.cues[state.activeIndex];
  if (current && time >= current.start && time <= current.end) return state.activeIndex;
  const next = state.cues[state.activeIndex + 1];
  if (next && time >= next.start && time <= next.end) return state.activeIndex + 1;
  const previous = state.cues[state.activeIndex - 1];
  if (previous && time >= previous.start && time <= previous.end) return state.activeIndex - 1;

  let low = 0;
  let high = state.cues.length - 1;
  let candidate = -1;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    if (state.cues[middle].start <= time) {
      candidate = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return candidate >= 0 && time <= state.cues[candidate].end ? candidate : -1;
}

function setActiveCue(index) {
  state.activeIndex = index;
  document.querySelectorAll('.review-cue.active').forEach((node) => node.classList.remove('active'));
  if (index >= 0) {
    const cue = state.cues[index];
    const node = el.cueList.querySelector(`[data-index="${index}"]`);
    if (node) {
      node.classList.add('active');
      if (state.followCue) {
        node.scrollIntoView({
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
          block: 'center',
          inline: 'nearest',
        });
      }
    }
    el.currentText.textContent = renderCueText(cue, state.bilingualLayout, state.showBilingual) || ' ';
    el.currentMeta.textContent = `#${index + 1} ${cue.startRaw} - ${cue.endRaw}`;
    el.currentRuleState.textContent = hasRuleWarning(cue.translatedText) ? '待檢查' : '已校稿';
  } else {
    el.currentText.textContent = '目前沒有對應字幕';
    el.currentMeta.textContent = '尚未選取字幕';
    el.currentRuleState.textContent = '等待播放';
  }
  updateBurnPreview();
}

async function applyRulesToAll() {
  if (!state.cues.length) {
    statusMessage('請先載入字幕後再套用規則');
    return;
  }
  if (!state.ruleFile) {
    statusMessage('請先在上方載入規則檔，再按「套用規則」');
    return;
  }
  const button = document.getElementById('applyRules');
  button.disabled = true;
  statusMessage('正在套用規則檔...');
  try {
    const ruleText = await state.ruleFile.text();
    const response = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/apply-bilingual-rules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ruleText, bilingualCues: normalizeBilingualCues(state.cues) }),
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || `HTTP ${response.status}`);
    loadSrtText(result.subtitle, `已套用規則：${result.changedCues}/${result.totalCues} 段字幕有修改`, result.bilingualCues, state.bilingualLayout);
  } catch (error) {
    statusMessage(`套用規則失敗：${error.message}`);
  } finally {
    button.disabled = false;
  }
}

function deleteCue(index) {
  const cue = state.cues[index];
  if (!cue) return;
  const confirmed = confirm(`確定刪除第 ${index + 1} 段字幕？\n\n${cue.text.slice(0, 80)}`);
  if (!confirmed) return;
  state.cues.splice(index, 1);
  rebuildCueIds();
  rebuildChangedSet();
  state.activeIndex = Math.min(index, state.cues.length - 1);
  renderCueList();
  updateStats();
  setActiveCue(state.activeIndex);
  statusMessage(`已刪除第 ${index + 1} 段字幕`);
  markReviewDirty();
}

function splitCue(index, textarea) {
  const cue = state.cues[index];
  if (!cue) return;
  const splitAt = getCueSplitIndex(cue.text, textarea);
  if (splitAt <= 0 || splitAt >= cue.text.length) {
    statusMessage('這段字幕太短，無法分割');
    return;
  }
  const firstText = cue.translatedText.slice(0, splitAt).trim();
  const secondText = cue.translatedText.slice(splitAt).trim();
  if (!firstText || !secondText) {
    statusMessage('分割點前後都需要有文字');
    return;
  }
  const midpoint = cue.start + Math.max(0.1, (cue.end - cue.start) / 2);
  const splitTime = Math.min(cue.end - 0.1, Math.max(cue.start + 0.1, midpoint));
  if (splitTime <= cue.start || splitTime >= cue.end) {
    statusMessage('這段字幕時間太短，無法分割');
    return;
  }
  const firstCue = {
    ...cue,
    end: splitTime,
    endRaw: formatSrtTime(splitTime),
    sourceText: splitBilingualText(cue.sourceText, splitAt / Math.max(1, cue.translatedText.length))[0],
    translatedText: firstText,
    text: firstText,
  };
  const secondCue = {
    ...cue,
    id: cue.id + 1,
    start: splitTime,
    startRaw: formatSrtTime(splitTime),
    sourceText: splitBilingualText(cue.sourceText, splitAt / Math.max(1, cue.translatedText.length))[1],
    translatedText: secondText,
    text: secondText,
    originalText: cue.originalText,
    originalStartRaw: cue.originalStartRaw,
    originalEndRaw: cue.originalEndRaw,
  };
  state.cues.splice(index, 1, firstCue, secondCue);
  rebuildCueIds();
  rebuildChangedSet();
  renderCueList();
  updateStats();
  setActiveCue(index);
  statusMessage(`已將第 ${index + 1} 段字幕分割成兩段`);
  markReviewDirty();
}

function getCueSplitIndex(text, textarea) {
  const value = String(text || '');
  const cursor = textarea && document.activeElement === textarea
    ? Number(textarea.selectionStart)
    : -1;
  if (Number.isInteger(cursor) && cursor > 0 && cursor < value.length) return cursor;
  const middle = Math.floor(value.length / 2);
  const candidates = [];
  for (let distance = 0; distance < value.length; distance += 1) {
    for (const pos of [middle - distance, middle + distance]) {
      if (pos <= 0 || pos >= value.length) continue;
      const char = value[pos];
      if (/[，。！？；、,.!?;\s\n]/.test(char)) candidates.push(pos + (/\s|\n/.test(char) ? 0 : 1));
    }
    if (candidates.length) break;
  }
  return candidates[0] || middle;
}

function splitBilingualText(text, ratio) {
  const value = String(text || '').trim();
  if (!value) return ['', ''];
  const target = Math.max(1, Math.min(value.length - 1, Math.round(value.length * ratio)));
  return [value.slice(0, target).trim(), value.slice(target).trim()];
}

function mergeCueWithNext(index) {
  const cue = state.cues[index];
  const nextCue = state.cues[index + 1];
  if (!cue || !nextCue) {
    statusMessage('沒有下一段可合併');
    return;
  }
  const confirmed = confirm(`確定將第 ${index + 1} 段與第 ${index + 2} 段合併？`);
  if (!confirmed) return;
  cue.end = nextCue.end;
  cue.endRaw = nextCue.endRaw;
  cue.sourceText = [cue.sourceText.trim(), nextCue.sourceText.trim()].filter(Boolean).join('\n');
  cue.translatedText = [cue.translatedText.trim(), nextCue.translatedText.trim()].filter(Boolean).join('\n');
  cue.text = cue.translatedText || cue.sourceText;
  state.cues.splice(index + 1, 1);
  rebuildCueIds();
  rebuildChangedSet();
  renderCueList();
  updateStats();
  setActiveCue(index);
  statusMessage(`已合併第 ${index + 1} 段與下一段字幕`);
  markReviewDirty();
}

function rebuildCueIds() {
  state.cues.forEach((cue, index) => {
    cue.id = index + 1;
  });
}

function rebuildChangedSet() {
  state.changed.clear();
  state.cues.forEach((cue, index) => {
    if (cue.sourceText !== cue.originalSourceText || cue.translatedText !== cue.originalTranslatedText || cue.startRaw !== cue.originalStartRaw || cue.endRaw !== cue.originalEndRaw) {
      state.changed.add(index);
    }
  });
}

function cleanSubtitleText(value) {
  return value
    .replace(/呃|啊|嗯|那個|就是|然後|這個|你知道吧|對吧/g, '')
    .replace(/所以呢/g, '所以')
    .replace(/[，。、：；（）()[\]「」『』"“”‘’]/g, '')
    .replace(/\b(open\s*ai)\b/gi, 'OPENAI')
    .replace(/\bgpt[-\s]?4\b/gi, 'GPT-4')
    .replace(/\bapi\b/gi, 'API')
    .replace(/\bai\b/gi, 'AI')
    .replace(/\bmoodle\b/gi, 'MOODLE')
    .replace(/\be3\b/gi, 'E3')
    .replace(/\s{3,}/g, '  ')
    .trim();
}

function hasRuleWarning(text) {
  return /呃|啊|嗯|那個|就是|然後|這個|你知道吧|對吧/.test(text)
    || /[，。、：；（）()[\]「」『』"“”‘’]/.test(text)
    || /\b(whisper|openai|api|ai|moodle|token|default|lms|evercam|kmplus)\b/.test(text);
}

function updateStats() {
  el.cueCount.textContent = String(state.cues.length);
  el.changedCount.textContent = String(state.changed.size);
  el.warningCount.textContent = String(state.cues.filter((cue) => hasRuleWarning(cue.text) || assessSubtitleCue(cue).reasons.length).length);
}

function getBurnSettings() {
  const position = document.getElementById('subtitlePosition').value;
  const alignment = position === 'top' ? 8 : position === 'middle' ? 5 : 2;
  return {
    fontFamily: document.getElementById('fontFamily').value,
    fontSize: Number(document.getElementById('fontSize').value),
    fontColor: document.getElementById('fontColor').value,
    outlineColor: document.getElementById('outlineColor').value,
    outlineWidth: Number(document.getElementById('outlineWidth').value),
    position,
    marginV: Number(document.getElementById('marginV').value),
    bold: document.getElementById('bold').value === 'true',
    alignment,
  };
}

function updateBurnPreview() {
  const settings = getBurnSettings();
  const cue = state.activeIndex >= 0 ? state.cues[state.activeIndex] : null;
  const preview = getAssPreviewMetrics();
  el.burnCaption.textContent = cue ? renderCueText(cue, state.bilingualLayout, state.showBilingual) : '字幕燒錄樣式預覽';
  el.burnCaption.style.fontFamily = settings.fontFamily;
  el.burnCaption.style.fontSize = `${Math.max(1, settings.fontSize * preview.scale)}px`;
  el.burnCaption.style.fontWeight = settings.bold ? '800' : '400';
  el.burnCaption.style.color = settings.fontColor;
  el.burnCaption.style.webkitTextStroke = `${Math.max(0, settings.outlineWidth * preview.scale)}px ${settings.outlineColor}`;
  el.burnOverlay.style.left = `${preview.left}px`;
  el.burnOverlay.style.right = `${preview.right}px`;
  el.burnOverlay.style.top = settings.position === 'top'
    ? `${Math.max(0, preview.top + settings.marginV * preview.scale)}px`
    : (settings.position === 'middle' ? `${Math.max(0, preview.top)}px` : 'auto');
  el.burnOverlay.style.bottom = settings.position === 'bottom'
    ? `${Math.max(0, preview.bottom + settings.marginV * preview.scale)}px`
    : (settings.position === 'middle' ? `${Math.max(0, preview.bottom)}px` : 'auto');
  el.burnOverlay.style.alignItems = settings.position === 'middle' ? 'center' : 'flex-start';
  el.burnOverlay.style.height = 'auto';
  el.commandBox.textContent = buildFfmpegStyle(settings);
}

function getAssPreviewMetrics() {
  const rect = el.reviewVideo?.getBoundingClientRect();
  const renderedHeight = rect?.height || el.reviewVideo?.clientHeight || 0;
  const renderedWidth = rect?.width || el.reviewVideo?.clientWidth || 0;
  if (!Number.isFinite(renderedHeight) || renderedHeight <= 0 || !Number.isFinite(renderedWidth) || renderedWidth <= 0) {
    return { scale: 1, left: 0, right: 0, top: 0, bottom: 0 };
  }
  const mediaWidth = el.reviewVideo.videoWidth || renderedWidth;
  const mediaHeight = el.reviewVideo.videoHeight || renderedHeight;
  const mediaAspect = mediaWidth > 0 && mediaHeight > 0 ? mediaWidth / mediaHeight : renderedWidth / renderedHeight;
  const containerAspect = renderedWidth / renderedHeight;
  let boxWidth = renderedWidth;
  let boxHeight = renderedHeight;
  let offsetX = 0;
  let offsetY = 0;
  if (containerAspect > mediaAspect) {
    boxWidth = renderedHeight * mediaAspect;
    offsetX = (renderedWidth - boxWidth) / 2;
  } else if (containerAspect < mediaAspect) {
    boxHeight = renderedWidth / mediaAspect;
    offsetY = (renderedHeight - boxHeight) / 2;
  }
  const horizontalInset = boxWidth * 0.05;
  return {
    scale: boxHeight / ASS_PLAY_RES_Y,
    left: offsetX + horizontalInset,
    right: offsetX + horizontalInset,
    top: offsetY,
    bottom: offsetY,
  };
}

async function saveReviewPackage() {
  const payload = {
    subtitle: buildSrt(),
    bilingualCues: normalizeBilingualCues(state.cues),
    bilingualLayout: state.bilingualLayout,
    settings: getBurnSettings(),
    manifest: {
      jobId,
      savedAt: new Date().toISOString(),
      cueCount: state.cues.length,
      changedCount: state.changed.size,
      warningCount: state.cues.filter((cue) => hasRuleWarning(cue.translatedText)).length,
      sourceVideo: state.videoFileName,
      sourceSubtitle: state.subtitleFileName,
    },
  };
  const response = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/save-review-package`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok || !result.ok) {
    statusMessage(`儲存失敗：${result.error || response.status}`);
    throw new Error(result.error || response.status);
  }
  statusMessage(`已儲存校稿包：${result.folder}`);
  return result;
}

async function burnExport() {
  if (!jobId) {
    statusMessage('缺少任務 ID，無法輸出');
    return;
  }
  const button = document.getElementById('burnExport');
  button.disabled = true;
  try {
    statusMessage('先儲存校稿包...');
    await saveReviewPackage();
    statusMessage('啟動硬燒錄輸出...');
    const response = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/burn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'hardsub', outputFormat: 'mp4', quality: 'h264-medium' }),
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || `HTTP ${response.status}`);
    statusMessage(result.message || '字幕輸出已啟動，請回任務頁查看進度');
  } catch (error) {
    statusMessage(`輸出失敗：${error.message}`);
  } finally {
    button.disabled = false;
  }
}

function buildSrt() {
  return serializeSrt(state.cues, state.bilingualLayout, state.showBilingual);
}

function buildVtt() {
  return serializeVtt(state.cues, state.bilingualLayout, state.showBilingual);
}

function downloadAss() {
  const body = state.cues.map((cue) => `Dialogue: 0,${formatAssTime(cue.start)},${formatAssTime(cue.end)},Default,,0,0,0,,${renderCueText(cue, state.bilingualLayout, state.showBilingual).replace(/\r?\n/g, '\\N').replace(/[{}]/g, '').replace(/,/g, '，')}`).join('\n');
  downloadBlob(new Blob([`[Script Info]\nTitle: Offline Subtitle Factory Bilingual Export\nScriptType: v4.00+\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n${body}\n`], { type: 'text/plain;charset=utf-8' }), 'media.edited.ass');
}

async function downloadSubtitle(format) {
  if (state.dirty) await saveSrt({ silent: true });
  if (jobId) {
    const response = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/subtitle?format=${encodeURIComponent(format)}`, { cache: 'no-store' });
    if (response.ok) {
      const blob = await response.blob();
      downloadBlob(blob, `${state.videoFileName || 'media'}.edited.${format}`);
      return;
    }
  }
  const text = format === 'vtt' ? buildVtt() : buildSrt();
  const type = format === 'vtt' ? 'text/vtt;charset=utf-8' : 'text/plain;charset=utf-8';
  downloadBlob(new Blob([text], { type }), `media.edited.${format}`);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function downloadSrt() {
  downloadSubtitle('srt');
}

function downloadVtt() {
  downloadSubtitle('vtt');
}

async function saveSrt(options = {}) {
  if (!jobId || state.saveInFlight) return false;
  clearTimeout(state.autosaveTimer);
  state.saveInFlight = true;
  const savingVersion = state.changeVersion;
  if (!options.silent) statusMessage('正在儲存字幕...');
  try {
    const response = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/save-review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subtitle: buildSrt(), bilingualCues: normalizeBilingualCues(state.cues), bilingualLayout: state.bilingualLayout }),
    });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || String(response.status));
    state.dirty = state.changeVersion !== savingVersion;
    statusMessage(state.dirty
      ? '已儲存先前變更，新的編輯即將自動儲存'
      : (options.silent ? '字幕已自動儲存' : `已另存 SRT：${result.files.subtitle}`));
    return true;
  } catch (error) {
    state.dirty = true;
    statusMessage(`儲存失敗：${error.message}`);
    return false;
  } finally {
    state.saveInFlight = false;
    if (state.dirty) {
      clearTimeout(state.autosaveTimer);
      state.autosaveTimer = setTimeout(() => saveSrt({ silent: true }), 500);
    }
  }
}

function markReviewDirty() {
  state.dirty = true;
  state.changeVersion += 1;
  clearTimeout(state.autosaveTimer);
  statusMessage('字幕有尚未儲存的變更');
  state.autosaveTimer = setTimeout(() => saveSrt({ silent: true }), 1500);
}

function setFollowCue(enabled, alignNow = false) {
  state.followCue = enabled;
  el.followCue.classList.toggle('primary', enabled);
  el.followCue.textContent = `自動跟隨：${enabled ? '開' : '暫停'}`;
  if (enabled && alignNow && state.activeIndex >= 0) setActiveCue(state.activeIndex);
}

function handleReviewShortcut(event) {
  const editing = event.target instanceof HTMLInputElement
    || event.target instanceof HTMLTextAreaElement
    || event.target instanceof HTMLSelectElement
    || event.target?.isContentEditable;
  if (editing) return;
  if (event.code === 'Space') {
    event.preventDefault();
    el.reviewVideo.paused ? el.reviewVideo.play() : el.reviewVideo.pause();
  } else if (event.altKey && event.key === 'ArrowLeft') {
    event.preventDefault();
    el.reviewVideo.currentTime = Math.max(0, el.reviewVideo.currentTime - 5);
  } else if (event.altKey && event.key === 'ArrowRight') {
    event.preventDefault();
    el.reviewVideo.currentTime = Math.min(el.reviewVideo.duration || Infinity, el.reviewVideo.currentTime + 5);
  } else if ((event.ctrlKey || event.metaKey) && event.key === 'ArrowUp') {
    event.preventDefault();
    jumpToCue(Math.max(0, state.activeIndex - 1));
  } else if ((event.ctrlKey || event.metaKey) && event.key === 'ArrowDown') {
    event.preventDefault();
    jumpToCue(Math.min(state.cues.length - 1, state.activeIndex + 1));
  }
}

function getTimeAdjustSeconds() {
  const value = Number(el.timeAdjustSeconds.value);
  return Number.isFinite(value) && value > 0 ? value : 0.5;
}

function setCueDuration(index, duration) {
  const cue = state.cues[index];
  if (!cue || !Number.isFinite(duration) || duration <= 0) return;
  const maxEnd = getCueEndLimit(index);
  cue.end = Math.min(cue.start + duration, maxEnd);
  cue.endRaw = formatSrtTime(cue.end);
  syncChangedState(index);
  renderCueList();
  updateStats();
  setActiveCue(index);
  markReviewDirty();
}

function adjustCueDuration(index, delta) {
  const cue = state.cues[index];
  if (!cue) return;
  setCueDuration(index, Math.max(0.1, cue.end - cue.start + delta));
}

function adjustAllCueDurations(delta) {
  state.cues.forEach((cue, index) => {
    const nextDuration = Math.max(0.1, cue.end - cue.start + delta);
    const maxEnd = getCueEndLimit(index);
    cue.end = Math.min(cue.start + nextDuration, maxEnd);
    cue.endRaw = formatSrtTime(cue.end);
    syncChangedState(index);
  });
  renderCueList();
  updateStats();
  updateActiveCue(true);
  statusMessage(`已${delta > 0 ? '增加' : '減少'}全片每句字幕長度 ${Math.abs(delta)} 秒`);
  markReviewDirty();
}

function getCueEndLimit(index) {
  const nextCue = state.cues[index + 1];
  if (nextCue) return Math.max(state.cues[index].start + 0.1, nextCue.start - 0.001);
  if (Number.isFinite(el.reviewVideo.duration) && el.reviewVideo.duration > 0) return el.reviewVideo.duration;
  return Number.POSITIVE_INFINITY;
}

function syncChangedState(index) {
  const cue = state.cues[index];
  const timeChanged = cue.startRaw !== cue.originalStartRaw || cue.endRaw !== cue.originalEndRaw;
  if (cue.sourceText !== cue.originalSourceText || cue.translatedText !== cue.originalTranslatedText || timeChanged) state.changed.add(index);
  else state.changed.delete(index);
}

function parseTime(value) {
  const match = value.match(/(\d+):(\d+):(\d+)[,.](\d+)/);
  if (!match) return 0;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(`0.${match[4].padEnd(3, '0').slice(0, 3)}`);
}

function formatSrtTime(seconds) {
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const milliseconds = totalMs % 1000;
  const totalSeconds = Math.floor(totalMs / 1000);
  const wholeSeconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  return `${pad(hours)}:${pad(minutes)}:${pad(wholeSeconds)},${String(milliseconds).padStart(3, '0')}`;
}

function formatClock(seconds) {
  if (!Number.isFinite(seconds)) return '00:00';
  const minutes = Math.floor(seconds / 60);
  const second = Math.floor(seconds % 60);
  return `${pad(minutes)}:${pad(second)}`;
}

function formatDuration(value) {
  return (Math.round(value * 10) / 10).toFixed(1);
}

function pad(value) {
  return String(value).padStart(2, '0');
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));
}

function buildFfmpegStyle(settings) {
  return [
    `FontName=${settings.fontFamily}`,
    `FontSize=${settings.fontSize}`,
    `Bold=${settings.bold ? 1 : 0}`,
    `PrimaryColour=${hexToAssColor(settings.fontColor)}`,
    `OutlineColour=${hexToAssColor(settings.outlineColor)}`,
    'BorderStyle=1',
    `Outline=${settings.outlineWidth}`,
    'Shadow=0',
    `Alignment=${settings.alignment}`,
    `MarginV=${settings.marginV}`,
  ].join(',');
}

function hexToAssColor(hex) {
  const clean = hex.replace('#', '');
  const red = clean.slice(0, 2);
  const green = clean.slice(2, 4);
  const blue = clean.slice(4, 6);
  return `&H00${blue}${green}${red}`.toUpperCase();
}

function statusMessage(message) {
  el.reviewStatus.textContent = message;
}

// ── 返回任務頁 ──────────────────────────────
document.getElementById('backToHome').addEventListener('click', () => {
  window.location.href = appUrl('/');
});
