import { applyGeminiActions } from './features/voice/executor.js';
import {
  analyzeInlineAudioWithGemini,
  GEMINI_KEY_STORAGE
} from './features/voice/geminiClient.js';
import {
  buildVoiceUndoPayload,
  formatHeadlessPopupMessage
} from './features/voice/summaryFormatter.js';
import { appState, initSync, setRole } from './state.js';

let engineReady = false;
let isRunning = false;
let activeRequestId = 0;
let activeAbortController = null;

function notifyReady() {
  try {
    window.JihoVoicePopupBridge?.onEngineReady?.();
  } catch (err) {
    console.warn('JihoVoicePopupBridge.onEngineReady failed:', err);
  }
}

function buildUndoPayloadJson(result) {
  const payload = buildVoiceUndoPayload(result);
  if (!payload) return '';
  try {
    return JSON.stringify(payload);
  } catch (_) {
    return '';
  }
}

function notifyResult(requestId, ok, summaryMessage, undoPayloadJson = '') {
  try {
    const bridge = window.JihoVoicePopupBridge;
    if (!bridge) return;
    const reqNum = Number(requestId) || 0;
    const okBool = Boolean(ok);
    const msgStr = String(summaryMessage || '');
    const undoStr = String(undoPayloadJson || '');
    if (typeof bridge.onResultWithUndo === 'function') {
      bridge.onResultWithUndo(reqNum, okBool, msgStr, undoStr);
    } else if (typeof bridge.onResult === 'function') {
      bridge.onResult(reqNum, okBool, msgStr);
    }
  } catch (err) {
    console.warn('JihoVoicePopupBridge.onResult failed:', err);
  }
}

function resolveHeadlessApiKey(nativeApiKey) {
  const liveFirestoreKey = typeof appState.geminiApiKey === 'string'
    ? appState.geminiApiKey.trim()
    : '';
  if (liveFirestoreKey) return liveFirestoreKey;

  const trimmedNativeKey = typeof nativeApiKey === 'string'
    ? nativeApiKey.trim()
    : '';
  if (trimmedNativeKey) return trimmedNativeKey;

  try {
    return (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
  } catch (_) {
    return '';
  }
}

function formatHeadlessError(err) {
  const raw = String(err?.message || '').trim();
  if (!raw) return '음성 분석 중 오류가 발생했어요. 다시 시도해 주세요.';
  if (err?.code === 'GEMINI_TIMEOUT' || /timeout|timed out/i.test(raw)) {
    return 'AI 응답이 지연되고 있어요. 잠시 후 다시 말씀해 주세요.';
  }
  if (/Failed to fetch|NetworkError|Load failed/i.test(raw)) {
    return '네트워크 연결이 불안정해요. 인터넷 연결을 확인한 뒤 다시 말씀해 주세요.';
  }
  if (/401|403|API key/i.test(raw)) {
    return 'Gemini API 키가 올바르지 않아요. 앱의 ⚙️ AI 설정에서 키를 확인해 주세요.';
  }
  if (/429|quota|RESOURCE_EXHAUSTED/i.test(raw)) {
    return 'AI 요청 한도에 도달했어요. 잠시 후 다시 말씀해 주세요.';
  }
  return `음성 분석에 실패했어요. (${raw})`;
}

function abortCurrentRequest(targetRequestId = null) {
  if (targetRequestId !== null && targetRequestId !== undefined && Number(targetRequestId) !== activeRequestId) {
    return;
  }
  const controller = activeAbortController;
  activeAbortController = null;
  activeRequestId = 0;
  isRunning = false;
  if (controller) {
    try {
      controller.abort();
    } catch (_) {}
  }
}

window.__isHeadlessVoiceReady = () => engineReady;
window.__abortHeadlessVoice = (targetRequestId = null) => abortCurrentRequest(targetRequestId);

window.__runHeadlessVoiceAudio = async (requestId, base64Audio, mimeType, role, nativeApiKey) => {
  const numericReqId = Number(requestId) || 0;

  // Always cancel any stale in-flight request before starting a new one
  if (isRunning || activeAbortController) {
    abortCurrentRequest(null);
  }

  const controller = new AbortController();
  activeRequestId = numericReqId;
  activeAbortController = controller;
  isRunning = true;

  const isStillCurrent = () =>
    activeRequestId === numericReqId && !controller.signal.aborted;

  try {
    if (typeof role === 'string' && role.trim()) {
      setRole(role.trim());
    }

    const apiKey = resolveHeadlessApiKey(nativeApiKey);
    if (!apiKey) {
      if (isStillCurrent()) {
        notifyResult(numericReqId, false, '앱의 ⚙️ AI 설정에서 Gemini API 키를 먼저 등록해 주세요.');
      }
      return;
    }

    if (!base64Audio || typeof base64Audio !== 'string') {
      if (isStillCurrent()) {
        notifyResult(numericReqId, false, '녹음된 음성이 비어 있어요. 다시 말씀해 주세요.');
      }
      return;
    }

    const actions = await analyzeInlineAudioWithGemini(
      base64Audio,
      mimeType || 'audio/mp4',
      apiKey,
      { signal: controller.signal }
    );
    if (!isStillCurrent()) return;

    const result = await applyGeminiActions(actions, { headless: true });
    if (!isStillCurrent()) return;

    const undoPayloadJson = buildUndoPayloadJson(result);
    const popupMessage = formatHeadlessPopupMessage(result) ||
      (result?.ok ? '기록이 완료되었어요.' : '기록할 내용을 찾지 못했어요.');
    notifyResult(
      numericReqId,
      Boolean(result?.ok),
      popupMessage,
      undoPayloadJson
    );
  } catch (err) {
    if (err?.name === 'AbortError' || !isStillCurrent()) {
      return;
    }
    console.error('Headless voice analysis error:', err);
    notifyResult(numericReqId, false, formatHeadlessError(err));
  } finally {
    if (activeRequestId === numericReqId) {
      activeRequestId = 0;
      activeAbortController = null;
      isRunning = false;
    }
  }
};

initSync(
  () => {},
  () => {
    engineReady = true;
    notifyReady();
  }
);
