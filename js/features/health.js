import { MAX_LOGS } from '../config.js';
import { appState, buildCareEvent, getCurrentRole, runBoardTransaction, saveState } from '../state.js';
import { showToast } from '../ui/toast.js';
import { formatTimeFromDate, getTodayKey } from '../utils.js';

export const FEVER_MED_GROUPS = {
  acetaminophen: {
    name: '아세트아미노펜',
    sameIntervalMs: 4 * 60 * 60 * 1000 // 4시간 (240분)
  },
  ibuprofen: {
    name: '이부/덱시부프로펜',
    sameIntervalMs: 6 * 60 * 60 * 1000 // 6시간 (360분)
  }
};

export const CROSS_GROUP_INTERVAL_MS = 2 * 60 * 60 * 1000; // 타 계열 교차 2시간 (120분)
export const FEVER_MED_WINDOW_MS = 24 * 60 * 60 * 1000; // 최근 24시간
export const HIGH_FEVER_TEMP_C = 38.0;
const MIN_TEMP_C = 34.0;
const MAX_TEMP_C = 42.5;

let lastHealthId = 0;

function nextHealthId() {
  const ts = Date.now();
  lastHealthId = ts > lastHealthId ? ts : lastHealthId + 1;
  return lastHealthId;
}

export function computeFeverMedStatus(healthLogs, nowMs = Date.now()) {
  const list = Array.isArray(healthLogs) ? healthLogs : [];
  let lastAceta = null;
  let lastIbu = null;

  for (const log of list) {
    if (!log || log.type !== 'fever_med') continue;
    const timeMs = Number(log.timeMs);
    if (!Number.isFinite(timeMs)) continue;
    const ageMs = nowMs - timeMs;
    if (ageMs < -60000 || ageMs > FEVER_MED_WINDOW_MS) continue;

    if (log.medGroup === 'acetaminophen') {
      if (!lastAceta || timeMs > lastAceta.timeMs) lastAceta = log;
    } else if (log.medGroup === 'ibuprofen') {
      if (!lastIbu || timeMs > lastIbu.timeMs) lastIbu = log;
    }
  }

  const buildGroupStatus = (groupKey, sameLast, otherLast) => {
    const meta = FEVER_MED_GROUPS[groupKey];
    const candidates = [];
    if (sameLast) {
      candidates.push(Number(sameLast.timeMs) + meta.sameIntervalMs);
    }
    if (otherLast) {
      candidates.push(Number(otherLast.timeMs) + CROSS_GROUP_INTERVAL_MS);
    }

    const nextAvailableMs = candidates.length > 0 ? Math.max(...candidates) : null;
    const remainingMs = nextAvailableMs !== null ? Math.max(0, nextAvailableMs - nowMs) : 0;
    const canTakeNow = remainingMs === 0;
    const nextTimeStr = nextAvailableMs !== null ? formatTimeFromDate(new Date(nextAvailableMs)) : '';

    return {
      medGroup: groupKey,
      medName: meta.name,
      lastTimeMs: sameLast ? Number(sameLast.timeMs) : null,
      lastTimeStr: sameLast
        ? (sameLast.timeStr || formatTimeFromDate(new Date(Number(sameLast.timeMs))))
        : '',
      dose: sameLast ? (sameLast.dose || '') : '',
      nextAvailableMs,
      nextTimeStr,
      remainingMs,
      canTakeNow
    };
  };

  return {
    hasRecentLogs: Boolean(lastAceta || lastIbu),
    acetaminophen: buildGroupStatus('acetaminophen', lastAceta, lastIbu),
    ibuprofen: buildGroupStatus('ibuprofen', lastIbu, lastAceta)
  };
}

export function undoHealthLog(entryId) {
  return runBoardTransaction((state) => {
    const currentLogs = state.healthLogs || [];
    const nextLogs = currentLogs.filter(log => log.id !== entryId);
    if (nextLogs.length === currentLogs.length) return null;
    return { healthLogs: nextLogs };
  }).then((res) => {
    if (res) {
      showToast('방금 기록을 취소했어요', { type: 'info', durationMs: 2500 });
    }
    return res;
  });
}

function readAndClearHealthNote(explicitNote) {
  if (explicitNote !== undefined) {
    return String(explicitNote || '').trim();
  }
  const noteInput = document.getElementById('healthNoteInput');
  const note = noteInput ? noteInput.value.trim() : '';
  if (noteInput) noteInput.value = '';
  return note;
}

export function recordTemperature(presetTempC = null, options = {}) {
  const tempInput = document.getElementById('tempInput');
  const rawVal = presetTempC !== null && presetTempC !== undefined
    ? presetTempC
    : (tempInput ? tempInput.value : '');
  const parsed = parseFloat(String(rawVal).trim());

  if (!Number.isFinite(parsed) || parsed < MIN_TEMP_C || parsed > MAX_TEMP_C) {
    showToast(`체온은 ${MIN_TEMP_C.toFixed(1)}℃ ~ ${MAX_TEMP_C.toFixed(1)}℃ 범위로 입력해 주세요.`, {
      type: 'error',
      durationMs: 3500
    });
    return Promise.resolve(null);
  }

  const tempC = Math.round(parsed * 10) / 10;
  const note = readAndClearHealthNote(options.note);
  if (tempInput && options.whoSuffix === undefined) {
    tempInput.value = '';
  }

  const nowDate = new Date();
  const timeMs = nowDate.getTime();
  const timeStr = formatTimeFromDate(nowDate);
  const role = getCurrentRole();
  const who = options.whoSuffix ? `${role}${options.whoSuffix}` : role;

  const newEntry = {
    id: nextHealthId(),
    type: 'temp',
    tempC,
    note,
    timeMs,
    timeStr,
    dateKey: getTodayKey(),
    who
  };

  const tempLabel = tempC.toFixed(1);
  const isHighFever = tempC >= HIGH_FEVER_TEMP_C;
  const eventTitle = isHighFever
    ? `🌡️ 지호 발열 ${tempLabel}℃`
    : `🌡️ 지호 체온 ${tempLabel}℃`;
  const bodyText = note ? `${timeStr} · ${note} · ${role}` : `${timeStr} · ${role}`;
  const lastEvent = buildCareEvent('health', eventTitle, bodyText, role);

  return runBoardTransaction((state) => ({
    healthLogs: [newEntry, ...(state.healthLogs || [])].slice(0, MAX_LOGS),
    lastEvent
  })).then((res) => {
    if (res) {
      const toastLabel = isHighFever ? `🌡️ 발열 ${tempLabel}℃ 기록됨 (${timeStr})` : `🌡️ 체온 ${tempLabel}℃ 기록됨 (${timeStr})`;
      showToast(toastLabel, {
        type: 'success',
        actionLabel: '되돌리기',
        onAction: () => undoHealthLog(newEntry.id)
      });
    }
    return res;
  });
}

export function recordFeverMed(medGroup) {
  const meta = FEVER_MED_GROUPS[medGroup];
  if (!meta) return Promise.resolve(null);

  const doseInput = document.getElementById('feverMedDoseInput');
  const dose = doseInput ? doseInput.value.trim() : '';
  if (doseInput) doseInput.value = '';
  const note = readAndClearHealthNote(undefined);

  const nowDate = new Date();
  const timeMs = nowDate.getTime();
  const timeStr = formatTimeFromDate(nowDate);
  const role = getCurrentRole();

  const newEntry = {
    id: nextHealthId(),
    type: 'fever_med',
    medGroup,
    medName: meta.name,
    dose,
    note,
    timeMs,
    timeStr,
    dateKey: getTodayKey(),
    who: role
  };

  const detailParts = [dose, note].filter(Boolean);
  const bodyText = detailParts.length > 0
    ? `${timeStr} · ${detailParts.join(' · ')} · ${role}`
    : `${timeStr} · ${role}`;
  const lastEvent = buildCareEvent('health', `💊 지호 해열제 (${meta.name})`, bodyText, role);

  return runBoardTransaction((state) => ({
    healthLogs: [newEntry, ...(state.healthLogs || [])].slice(0, MAX_LOGS),
    lastEvent
  })).then((res) => {
    if (res) {
      const doseSuffix = dose ? ` ${dose}` : '';
      showToast(`💊 ${meta.name}${doseSuffix} 기록됨 (${timeStr})`, {
        type: 'success',
        actionLabel: '되돌리기',
        onAction: () => undoHealthLog(newEntry.id)
      });
    }
    return res;
  });
}

export function recordBowel(subtype, icon, options = {}) {
  const note = readAndClearHealthNote(options.note);
  const nowDate = new Date();
  const timeMs = nowDate.getTime();
  const timeStr = formatTimeFromDate(nowDate);
  const role = getCurrentRole();
  const who = options.whoSuffix ? `${role}${options.whoSuffix}` : role;

  const newEntry = {
    id: nextHealthId(),
    type: 'bowel',
    subtype,
    icon,
    note,
    timeMs,
    timeStr,
    dateKey: getTodayKey(),
    who
  };

  const bodyText = note ? `${timeStr} · ${note} · ${role}` : `${timeStr} · ${role}`;
  const lastEvent = buildCareEvent('health', `${icon} 지호 배변 (${subtype})`, bodyText, role);

  return runBoardTransaction((state) => ({
    healthLogs: [newEntry, ...(state.healthLogs || [])].slice(0, MAX_LOGS),
    lastEvent
  })).then((res) => {
    if (res) {
      showToast(`${icon} ${subtype} 기록됨 (${timeStr})`, {
        type: 'success',
        actionLabel: '되돌리기',
        onAction: () => undoHealthLog(newEntry.id)
      });
    }
    return res;
  });
}

export function recordCondition(tag, icon, options = {}) {
  const note = readAndClearHealthNote(options.note);
  const nowDate = new Date();
  const timeMs = nowDate.getTime();
  const timeStr = formatTimeFromDate(nowDate);
  const role = getCurrentRole();
  const who = options.whoSuffix ? `${role}${options.whoSuffix}` : role;

  const newEntry = {
    id: nextHealthId(),
    type: 'condition',
    tag,
    icon,
    note,
    timeMs,
    timeStr,
    dateKey: getTodayKey(),
    who
  };

  const bodyText = note ? `${timeStr} · ${note} · ${role}` : `${timeStr} · ${role}`;
  const lastEvent = buildCareEvent('health', `${icon} 지호 컨디션 (${tag})`, bodyText, role);

  return runBoardTransaction((state) => ({
    healthLogs: [newEntry, ...(state.healthLogs || [])].slice(0, MAX_LOGS),
    lastEvent
  })).then((res) => {
    if (res) {
      showToast(`${icon} ${tag} 기록됨 (${timeStr})`, {
        type: 'success',
        actionLabel: '되돌리기',
        onAction: () => undoHealthLog(newEntry.id)
      });
    }
    return res;
  });
}

export function deleteHealthLog(id) {
  if (confirm('이 건강 기록을 삭제할까요?')) {
    appState.healthLogs = (appState.healthLogs || []).filter(log => log.id !== id);
    saveState(['healthLogs']);
  }
}
