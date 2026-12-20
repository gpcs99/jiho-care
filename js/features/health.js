import { MAX_LOGS } from '../config.js';
import { appState, buildCareEvent, getCurrentRole, runBoardTransaction } from '../state.js';
import { closeManagedModal, openManagedModal } from '../ui/modalManager.js';
import { showToast } from '../ui/toast.js';
import {
  buildDateKey,
  formatDateTimeLabel,
  formatTime24ToKo,
  formatTimeFromDate,
  getTodayKey,
  parseKoTimeTo24,
  toTimeInputValue
} from '../utils.js';
import {
  BOWEL_ICON_MAP,
  buildTimeMsForDateKey,
  CONDITION_ICON_MAP,
  CROSS_GROUP_INTERVAL_MS,
  FEVER_MED_GROUPS,
  FEVER_MED_WINDOW_MS,
  HIGH_FEVER_TEMP_C,
  MAX_TEMP_C,
  MIN_TEMP_C,
  parseTimeInputHHMM,
  sortHealthLogsDesc
} from './healthHelpers.js';

export {
  buildTimeMsForDateKey,
  CROSS_GROUP_INTERVAL_MS,
  FEVER_MED_GROUPS,
  FEVER_MED_WINDOW_MS,
  HIGH_FEVER_TEMP_C,
  MAX_TEMP_C,
  MIN_TEMP_C,
  parseTimeInputHHMM,
  sortHealthLogsDesc
};

let lastHealthId = 0;
let editingHealthId = null;

function nextHealthId() {
  const ts = Date.now();
  lastHealthId = ts > lastHealthId ? ts : lastHealthId + 1;
  return lastHealthId;
}

function resolveEntryDate(customTimeMs) {
  const ts = Number(customTimeMs);
  return Number.isFinite(ts) && ts > 0 ? new Date(ts) : new Date();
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

  const entryDate = resolveEntryDate(options.timeMs);
  const timeMs = entryDate.getTime();
  const timeStr = formatTimeFromDate(entryDate);
  const dateKey = buildDateKey(entryDate);
  const timeLabel = formatDateTimeLabel(dateKey, timeStr);
  const role = getCurrentRole();
  const who = options.whoSuffix ? `${role}${options.whoSuffix}` : role;

  const newEntry = {
    id: nextHealthId(),
    type: 'temp',
    tempC,
    note,
    timeMs,
    timeStr,
    dateKey,
    who
  };

  const tempLabel = tempC.toFixed(1);
  const isHighFever = tempC >= HIGH_FEVER_TEMP_C;
  const eventTitle = isHighFever
    ? `🌡️ 지호 발열 ${tempLabel}℃`
    : `🌡️ 지호 체온 ${tempLabel}℃`;
  const bodyText = note ? `${timeLabel} · ${note} · ${role}` : `${timeLabel} · ${role}`;
  const lastEvent = buildCareEvent('health', eventTitle, bodyText, role);

  return runBoardTransaction((state) => ({
    healthLogs: sortHealthLogsDesc([newEntry, ...(state.healthLogs || [])]).slice(0, MAX_LOGS),
    lastEvent
  })).then((res) => {
    if (res && !options.silentToast) {
      const toastLabel = isHighFever
        ? `🌡️ 발열 ${tempLabel}℃ 기록됨 (${timeLabel})`
        : `🌡️ 체온 ${tempLabel}℃ 기록됨 (${timeLabel})`;
      showToast(toastLabel, {
        type: 'success',
        actionLabel: '되돌리기',
        onAction: () => undoHealthLog(newEntry.id)
      });
    }
    return res;
  });
}

export function recordFeverMed(medGroup, options = {}) {
  const meta = FEVER_MED_GROUPS[medGroup];
  if (!meta) return Promise.resolve(null);

  let dose = '';
  if (options.dose !== undefined) {
    dose = String(options.dose || '').trim();
  } else {
    const doseInput = document.getElementById('feverMedDoseInput');
    dose = doseInput ? doseInput.value.trim() : '';
    if (doseInput) doseInput.value = '';
  }
  const note = readAndClearHealthNote(options.note);

  const entryDate = resolveEntryDate(options.timeMs);
  const timeMs = entryDate.getTime();
  const timeStr = formatTimeFromDate(entryDate);
  const dateKey = buildDateKey(entryDate);
  const timeLabel = formatDateTimeLabel(dateKey, timeStr);
  const role = getCurrentRole();
  const who = options.whoSuffix ? `${role}${options.whoSuffix}` : role;

  const newEntry = {
    id: nextHealthId(),
    type: 'fever_med',
    medGroup,
    medName: meta.name,
    dose,
    note,
    timeMs,
    timeStr,
    dateKey,
    who
  };

  const detailParts = [dose, note].filter(Boolean);
  const bodyText = detailParts.length > 0
    ? `${timeLabel} · ${detailParts.join(' · ')} · ${role}`
    : `${timeLabel} · ${role}`;
  const lastEvent = buildCareEvent('health', `💊 지호 해열제 (${meta.name})`, bodyText, role);

  return runBoardTransaction((state) => ({
    healthLogs: sortHealthLogsDesc([newEntry, ...(state.healthLogs || [])]).slice(0, MAX_LOGS),
    lastEvent
  })).then((res) => {
    if (res && !options.silentToast) {
      const doseSuffix = dose ? ` ${dose}` : '';
      showToast(`💊 ${meta.name}${doseSuffix} 기록됨 (${timeLabel})`, {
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
  const entryDate = resolveEntryDate(options.timeMs);
  const timeMs = entryDate.getTime();
  const timeStr = formatTimeFromDate(entryDate);
  const dateKey = buildDateKey(entryDate);
  const timeLabel = formatDateTimeLabel(dateKey, timeStr);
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
    dateKey,
    who
  };

  const bodyText = note ? `${timeLabel} · ${note} · ${role}` : `${timeLabel} · ${role}`;
  const lastEvent = buildCareEvent('health', `${icon} 지호 배변 (${subtype})`, bodyText, role);

  return runBoardTransaction((state) => ({
    healthLogs: sortHealthLogsDesc([newEntry, ...(state.healthLogs || [])]).slice(0, MAX_LOGS),
    lastEvent
  })).then((res) => {
    if (res && !options.silentToast) {
      showToast(`${icon} ${subtype} 기록됨 (${timeLabel})`, {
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
  const entryDate = resolveEntryDate(options.timeMs);
  const timeMs = entryDate.getTime();
  const timeStr = formatTimeFromDate(entryDate);
  const dateKey = buildDateKey(entryDate);
  const timeLabel = formatDateTimeLabel(dateKey, timeStr);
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
    dateKey,
    who
  };

  const bodyText = note ? `${timeLabel} · ${note} · ${role}` : `${timeLabel} · ${role}`;
  const lastEvent = buildCareEvent('health', `${icon} 지호 컨디션 (${tag})`, bodyText, role);

  return runBoardTransaction((state) => ({
    healthLogs: sortHealthLogsDesc([newEntry, ...(state.healthLogs || [])]).slice(0, MAX_LOGS),
    lastEvent
  })).then((res) => {
    if (res && !options.silentToast) {
      showToast(`${icon} ${tag} 기록됨 (${timeLabel})`, {
        type: 'success',
        actionLabel: '되돌리기',
        onAction: () => undoHealthLog(newEntry.id)
      });
    }
    return res;
  });
}

export function openHealthEditModal(id) {
  const log = (appState.healthLogs || []).find(l => l.id === id);
  if (!log) {
    showToast('이미 삭제된 기록입니다.', { type: 'info', durationMs: 3000 });
    return;
  }

  editingHealthId = id;
  const titleEl = document.getElementById('healthEditModalTitle');
  const dateBadgeEl = document.getElementById('healthEditDateBadge');
  const bowelGroup = document.getElementById('healthEditBowelGroup');
  const tempGroup = document.getElementById('healthEditTempGroup');
  const feverMedGroup = document.getElementById('healthEditFeverMedGroup');
  const conditionGroup = document.getElementById('healthEditConditionGroup');

  bowelGroup?.classList.add('hidden');
  tempGroup?.classList.add('hidden');
  feverMedGroup?.classList.add('hidden');
  conditionGroup?.classList.add('hidden');

  if (dateBadgeEl) {
    dateBadgeEl.textContent = log.dateKey || '';
    dateBadgeEl.classList.toggle('hidden', !log.dateKey);
  }

  if (log.type === 'bowel') {
    if (titleEl) titleEl.textContent = '💩 배변 기록 수정';
    bowelGroup?.classList.remove('hidden');
    const subtype = BOWEL_ICON_MAP[log.subtype] ? log.subtype : '대변';
    const icon = BOWEL_ICON_MAP[subtype];
    const sel = document.getElementById('healthEditBowelSubtype');
    if (sel) sel.value = `${subtype}|${icon}`;
  } else if (log.type === 'temp') {
    if (titleEl) titleEl.textContent = '🌡️ 체온 기록 수정';
    tempGroup?.classList.remove('hidden');
    const input = document.getElementById('healthEditTempC');
    if (input) {
      const val = Number(log.tempC);
      input.value = Number.isFinite(val) ? val.toFixed(1) : '';
    }
  } else if (log.type === 'fever_med') {
    if (titleEl) titleEl.textContent = '💊 해열제 기록 수정';
    feverMedGroup?.classList.remove('hidden');
    const groupSel = document.getElementById('healthEditMedGroup');
    if (groupSel) {
      groupSel.value = FEVER_MED_GROUPS[log.medGroup] ? log.medGroup : 'acetaminophen';
    }
    const doseInput = document.getElementById('healthEditDose');
    if (doseInput) doseInput.value = log.dose || '';
  } else if (log.type === 'condition') {
    if (titleEl) titleEl.textContent = '🩺 컨디션 기록 수정';
    conditionGroup?.classList.remove('hidden');
    const tag = CONDITION_ICON_MAP[log.tag] ? log.tag : '컨디션 좋음';
    const icon = CONDITION_ICON_MAP[tag];
    const sel = document.getElementById('healthEditConditionTag');
    if (sel) sel.value = `${tag}|${icon}`;
  } else {
    if (titleEl) titleEl.textContent = '🩺 건강 기록 수정';
  }

  const timeInput = document.getElementById('healthEditTime');
  if (timeInput) {
    timeInput.value = parseKoTimeTo24(log.timeStr) || (log.timeMs ? toTimeInputValue(log.timeMs) : '');
  }
  const noteInput = document.getElementById('healthEditNote');
  if (noteInput) noteInput.value = log.note || '';

  document.getElementById('healthEditModal')?.classList.remove('hidden');
  openManagedModal('healthEditModal');
}

export function closeHealthEditModalDom() {
  editingHealthId = null;
  const tempInput = document.getElementById('healthEditTempC');
  if (tempInput) tempInput.value = '';
  const doseInput = document.getElementById('healthEditDose');
  if (doseInput) doseInput.value = '';
  const noteInput = document.getElementById('healthEditNote');
  if (noteInput) noteInput.value = '';
  document.getElementById('healthEditModal')?.classList.add('hidden');
}

export function closeHealthEditModal() {
  closeManagedModal('healthEditModal');
}

export function saveHealthEdit(e) {
  if (e) e.preventDefault();
  if (editingHealthId === null) return Promise.resolve(null);

  const targetId = editingHealthId;
  const current = (appState.healthLogs || []).find(l => l.id === targetId);
  if (!current) {
    closeHealthEditModal();
    showToast('이미 삭제된 기록입니다.', { type: 'info', durationMs: 3000 });
    return Promise.resolve(null);
  }

  const timeVal = document.getElementById('healthEditTime')?.value?.trim() || '';
  let parsedTime = null;
  if (timeVal) {
    parsedTime = parseTimeInputHHMM(timeVal);
    if (!parsedTime) {
      showToast('올바른 시간 형식(HH:MM)으로 입력해 주세요.', { type: 'error', durationMs: 3500 });
      return Promise.resolve(null);
    }
  }

  const noteVal = document.getElementById('healthEditNote')?.value?.trim() || '';
  const typePatch = {};

  if (current.type === 'bowel') {
    const rawVal = document.getElementById('healthEditBowelSubtype')?.value || '';
    const [subtype] = rawVal.split('|');
    if (!BOWEL_ICON_MAP[subtype]) {
      showToast('올바른 배변 분류를 선택해 주세요.', { type: 'error', durationMs: 3500 });
      return Promise.resolve(null);
    }
    typePatch.subtype = subtype;
    typePatch.icon = BOWEL_ICON_MAP[subtype];
  } else if (current.type === 'temp') {
    const rawTemp = document.getElementById('healthEditTempC')?.value || '';
    const parsedTemp = parseFloat(String(rawTemp).trim());
    if (!Number.isFinite(parsedTemp) || parsedTemp < MIN_TEMP_C || parsedTemp > MAX_TEMP_C) {
      showToast(`체온은 ${MIN_TEMP_C.toFixed(1)}℃ ~ ${MAX_TEMP_C.toFixed(1)}℃ 범위로 입력해 주세요.`, {
        type: 'error',
        durationMs: 3500
      });
      return Promise.resolve(null);
    }
    typePatch.tempC = Math.round(parsedTemp * 10) / 10;
  } else if (current.type === 'fever_med') {
    const medGroup = document.getElementById('healthEditMedGroup')?.value || '';
    const meta = FEVER_MED_GROUPS[medGroup];
    if (!meta) {
      showToast('올바른 해열제 계열을 선택해 주세요.', { type: 'error', durationMs: 3500 });
      return Promise.resolve(null);
    }
    typePatch.medGroup = medGroup;
    typePatch.medName = meta.name;
    typePatch.dose = document.getElementById('healthEditDose')?.value?.trim() || '';
  } else if (current.type === 'condition') {
    const rawVal = document.getElementById('healthEditConditionTag')?.value || '';
    const [tag] = rawVal.split('|');
    if (!CONDITION_ICON_MAP[tag]) {
      showToast('올바른 컨디션 상태를 선택해 주세요.', { type: 'error', durationMs: 3500 });
      return Promise.resolve(null);
    }
    typePatch.tag = tag;
    typePatch.icon = CONDITION_ICON_MAP[tag];
  }

  let deletedDuringSave = false;
  return runBoardTransaction((state) => {
    deletedDuringSave = false;
    const list = state.healthLogs || [];
    const idx = list.findIndex(l => l.id === targetId);
    if (idx === -1) {
      deletedDuringSave = true;
      return null;
    }
    const existing = list[idx];
    const nextEntry = {
      ...existing,
      ...typePatch,
      note: noteVal
    };
    if (parsedTime) {
      nextEntry.timeStr = formatTime24ToKo(parsedTime.hh, parsedTime.mm);
      nextEntry.timeMs = buildTimeMsForDateKey(existing.dateKey, parsedTime.hh, parsedTime.mm, existing.timeMs);
    }
    const nextLogs = list.map((item, i) => (i === idx ? nextEntry : item));
    return {
      healthLogs: sortHealthLogsDesc(nextLogs).slice(0, MAX_LOGS)
    };
  }).then((res) => {
    closeHealthEditModal();
    if (!res && deletedDuringSave) {
      showToast('이미 삭제된 기록입니다.', { type: 'info', durationMs: 3000 });
      return null;
    }
    if (res) {
      showToast('건강 기록을 수정했어요', { type: 'success', durationMs: 2500 });
    }
    return res;
  });
}

export function deleteEditingHealthLog() {
  if (editingHealthId === null) return Promise.resolve(null);
  if (!confirm('이 건강 기록을 삭제할까요?')) return Promise.resolve(null);
  const targetId = editingHealthId;
  closeHealthEditModal();
  return runBoardTransaction((state) => {
    const currentLogs = state.healthLogs || [];
    const nextLogs = currentLogs.filter(log => log.id !== targetId);
    if (nextLogs.length === currentLogs.length) return null;
    return { healthLogs: nextLogs };
  }).then((res) => {
    if (res) {
      showToast('건강 기록을 삭제했어요', { type: 'info', durationMs: 2500 });
    }
    return res;
  });
}

export function deleteHealthLog(id) {
  if (!confirm('이 건강 기록을 삭제할까요?')) return Promise.resolve(null);
  return runBoardTransaction((state) => {
    const currentLogs = state.healthLogs || [];
    const nextLogs = currentLogs.filter(log => log.id !== id);
    if (nextLogs.length === currentLogs.length) return null;
    return { healthLogs: nextLogs };
  }).then((res) => {
    if (res) {
      showToast('건강 기록을 삭제했어요', { type: 'info', durationMs: 2500 });
    }
    return res;
  });
}
